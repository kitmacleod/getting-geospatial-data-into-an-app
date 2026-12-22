// UK daily rainfall, read straight from stored files by the browser.
//
// The same data is stored twice, cut into pieces ("chunks") in two ways:
//   maps:   each piece holds the whole UK for one day
//   series: each piece holds the whole year for a 50 km x 50 km square
// The app reads whichever copy suits the question.

import * as zarr from "./vendor/zarrita.js";

// To use your own data, change these addresses and the names below. They can be on
// another site, as long as that site lets web pages read its files (CORS).
const STORES = {
  maps: new URL("data/maps.zarr", import.meta.url).href,
  series: new URL("data/series.zarr", import.meta.url).href,
};
const VARIABLE = "rainfall"; // stored as time, y, x
const X = "projection_x_coordinate";
const Y = "projection_y_coordinate";
const FIRST_VIEW = "2024-01-02";
const DAY = 86400000;

const $ = (id) => document.getElementById(id);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const niceDate = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

let maps, series, x, y, dates; // filled in by start()
let shownDay = 0;              // position of the chosen day in the time dimension
let shownMap = null;           // values for the chosen day
let place = null;              // { ix, iy, values } for the chosen place

// ---------- Reading data ----------

let bytesDownloaded = 0;

// Counts what is downloaded, so that the page can show it.
class CountingStore {
  constructor(url) { this.inner = new zarr.FetchStore(url); }
  async get(key, options) {
    const bytes = await this.inner.get(key, options);
    bytesDownloaded += bytes?.length ?? 0;
    return bytes;
  }
}

async function logged(label, job) {
  const before = bytesDownloaded;
  const started = performance.now();
  setStatus(`Fetching ${label}…`);
  const chunk = await job();
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const row = $("log").tBodies[0].insertRow(0);
  for (const text of [label, megabytes(bytesDownloaded - before), megabytes(chunk.data.byteLength), `${seconds} s`]) {
    row.insertCell().textContent = text;
  }
  setStatus("");
  return chunk;
}

// Keeps the last few pieces, so stepping through a week needs one download.
const kept = new Map();
function getPiece(name, array, position, label) {
  const key = `${name}/${position}`;
  if (!kept.has(key)) {
    const piece = logged(label, () => array.getChunk(position));
    piece.catch(() => kept.delete(key));
    kept.set(key, piece);
    if (kept.size > 4) kept.delete(kept.keys().next().value);
  }
  return kept.get(key);
}

// Turns "hours since 1800-01-01 00:00:00" and numbers into dates.
function decodeTimes(values, units) {
  const [, unit, origin] = units.match(/^(\w+?)s? since (.+)$/);
  const size = { day: DAY, hour: 3600000, minute: 60000, second: 1000 }[unit];
  const [date, time = "00:00:00"] = origin.trim().split(/[ T]/);
  const start = Date.parse(`${date}T${time.slice(0, 8).padEnd(8, ":00")}Z`);
  if (!size || Number.isNaN(start)) throw new Error(`Cannot read time units "${units}"`);
  return Array.from(values, (v) => start + Number(v) * size);
}

// Stored numbers may be packed: real value = stored value x scale_factor + add_offset.
// Missing values (the sea) become NaN.
function unpacker(array) {
  const { _FillValue, scale_factor = 1, add_offset = 0 } = array.attrs;
  return (stored) => (stored === _FillValue || Math.abs(stored) > 1e19 ? NaN : stored * scale_factor + add_offset);
}

async function readMap(day) {
  const [days, rows, columns] = maps.chunks;
  if (rows < y.length || columns < x.length) throw new Error("The map copy must hold the whole area in each piece");
  const piece = await getPiece("maps", maps, [Math.floor(day / days), 0, 0], `map from ${niceDate(dates[day - (day % days)])}, ${days} day${days > 1 ? "s" : ""}`);
  const unpack = unpacker(maps);
  const [toDay, toRow, toColumn] = piece.stride;
  return (ix, iy) => unpack(piece.data[(day % days) * toDay + iy * toRow + ix * toColumn]);
}

async function readSeries(ix, iy) {
  const [days, rows, columns] = series.chunks;
  const unpack = unpacker(series);
  const values = new Float64Array(dates.length);
  for (let block = 0; block * days < dates.length; block++) {
    const piece = await getPiece("series", series, [block, Math.floor(iy / rows), Math.floor(ix / columns)], `${Math.min(days, dates.length)} days for ${rows} × ${columns} grid cells`);
    const [toDay, toRow, toColumn] = piece.stride;
    const offset = (iy % rows) * toRow + (ix % columns) * toColumn;
    for (let d = 0; d < days && block * days + d < dates.length; d++) values[block * days + d] = unpack(piece.data[offset + d * toDay]);
  }
  return values;
}

// ---------- Drawing ----------

// One hue from light to dark: more rain is darker.
const RAMP = ["#e9f3fd", "#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
const COLOURS = Array.from({ length: 256 }, (_, i) => {
  const at = (i / 255) * (RAMP.length - 1), low = Math.min(Math.floor(at), RAMP.length - 2), part = at - low;
  const rgb = (hex) => [1, 3, 5].map((c) => parseInt(hex.slice(c, c + 2), 16));
  const a = rgb(RAMP[low]), b = rgb(RAMP[low + 1]);
  return a.map((v, c) => Math.round(v + (b[c] - v) * part));
});

function drawMap() {
  const canvas = $("map"), width = x.length, height = y.length;
  canvas.width = width;
  canvas.height = height;
  const sample = [];
  for (let iy = 0; iy < height; iy += 5) for (let ix = 0; ix < width; ix += 5) {
    const value = shownMap(ix, iy);
    if (!Number.isNaN(value)) sample.push(value);
  }
  sample.sort((a, b) => a - b);
  // The scale stops at the 98th percentile, so one very wet spot does not wash out the rest.
  const top = Math.max(1, Math.ceil(sample[Math.floor(sample.length * 0.98)] ?? 1));
  const context = canvas.getContext("2d"), image = context.createImageData(width, height);
  const northFirst = y[0] > y[y.length - 1];
  for (let row = 0; row < height; row++) {
    const iy = northFirst ? row : height - 1 - row;
    for (let ix = 0; ix < width; ix++) {
      const value = shownMap(ix, iy);
      if (Number.isNaN(value)) continue; // sea stays transparent
      const [r, g, b] = COLOURS[Math.max(0, Math.min(255, Math.round((value / top) * 255)))];
      image.data.set([r, g, b, 255], (row * width + ix) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  $("map-title").textContent = `Rainfall on ${niceDate(dates[shownDay])}`;
  $("legend-max").textContent = `${top}+ mm`;
}

function drawLegend() {
  const context = $("legend-bar").getContext("2d");
  COLOURS.forEach(([r, g, b], i) => { context.fillStyle = `rgb(${r},${g},${b})`; context.fillRect(i, 0, 1, 1); });
}

function placeMarker() {
  const marker = $("marker");
  const column = (place.ix + 0.5) / x.length, row = (place.iy + 0.5) / y.length;
  marker.style.left = `${column * 100}%`;
  marker.style.top = `${(y[0] > y[y.length - 1] ? row : 1 - row) * 100}%`;
  marker.hidden = false;
}

function drawChart() {
  if (!place) return;
  const year = new Date(dates[shownDay]).getUTCFullYear();
  const days = [];
  dates.forEach((ms, i) => { if (new Date(ms).getUTCFullYear() === year) days.push({ ms, i, value: place.values[i] }); });
  const here = `easting ${x[place.ix]}, northing ${y[place.iy]}`;
  const valid = days.filter((d) => !Number.isNaN(d.value));
  $("chart-hover").textContent = "";
  $("table").replaceChildren();
  $("chart-title").textContent = `Daily rainfall in ${year}`;
  if (!valid.length) {
    $("chart").replaceChildren();
    $("chart-hover").textContent = `No data at ${here}. It is probably sea or outside the UK.`;
    return;
  }

  const W = 640, H = 260, left = 40, right = 8, above = 12, below = 28;
  const largest = Math.max(1, ...valid.map((d) => d.value));
  const step = [1, 2, 5, 10, 20, 50, 100].find((s) => largest / s <= 5) ?? 200;
  const top = Math.ceil(largest / step) * step;
  const slot = (W - left - right) / days.length;
  const across = (n) => left + n * slot, up = (v) => H - below - (v / top) * (H - above - below);
  const parts = [];
  for (let v = 0; v <= top; v += step) parts.push(`<line class="grid" x1="${left}" x2="${W - right}" y1="${up(v)}" y2="${up(v)}"/><text x="${left - 6}" y="${up(v) + 4}" text-anchor="end">${v}</text>`);
  days.forEach((d, n) => {
    const date = new Date(d.ms);
    if (date.getUTCDate() === 1) parts.push(`<text x="${across(n)}" y="${H - 8}">${date.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</text>`);
    if (!Number.isNaN(d.value)) parts.push(`<rect class="bar${d.i === shownDay ? " current" : ""}" x="${across(n)}" y="${up(d.value)}" width="${slot * 0.8}" height="${H - below - up(d.value)}"/>`);
  });
  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily rainfall in ${year} at ${here}, in millimetres">${parts.join("")}</svg>`;
  const total = valid.reduce((sum, d) => sum + d.value, 0);
  const summary = `Millimetres per day at ${here}. Total for ${year}: ${Math.round(total)} mm.`;
  $("chart-hover").textContent = summary;
  const svg = $("chart").firstElementChild;
  svg.onpointermove = (event) => {
    const box = svg.getBoundingClientRect();
    const day = days[Math.floor((((event.clientX - box.left) / box.width) * W - left) / slot)];
    $("chart-hover").textContent = day && !Number.isNaN(day.value) ? `${niceDate(day.ms)}: ${day.value.toFixed(1)} mm` : summary;
  };
  svg.onpointerleave = () => { $("chart-hover").textContent = summary; };

  const months = new Map();
  for (const d of valid) {
    const month = new Date(d.ms).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
    months.set(month, (months.get(month) ?? 0) + d.value);
  }
  $("table").innerHTML = "<tr><th>Month</th><th>Total (mm)</th></tr>" + [...months].map(([m, v]) => `<tr><td>${m}</td><td>${v.toFixed(1)}</td></tr>`).join("");
}

// ---------- Responding to the user ----------

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", isError);
}

function report(error) {
  console.error(error);
  setStatus(`Could not read the data: ${error.message}. The storage may be offline, or may not allow web pages to read it.`, true);
}

const nearest = (values, target) => values.reduce((best, v, i) => (Math.abs(v - target) < Math.abs(values[best] - target) ? i : best), 0);

async function showDay(day) {
  shownDay = Math.max(0, Math.min(dates.length - 1, day));
  $("date").value = iso(dates[shownDay]);
  drawChart();
  const wanted = shownDay;
  const map = await readMap(wanted);
  if (wanted !== shownDay) return; // a newer choice was made while this one loaded
  shownMap = map;
  drawMap();
}

let latestPlace = 0;
async function showPlace(ix, iy) {
  const request = ++latestPlace;
  const values = await readSeries(ix, iy);
  if (request !== latestPlace) return;
  place = { ix, iy, values };
  $("easting").value = x[ix];
  $("northing").value = y[iy];
  placeMarker();
  drawChart();
}

function cellUnder(event) {
  const box = $("map").getBoundingClientRect();
  const ix = Math.floor(((event.clientX - box.left) / box.width) * x.length);
  const row = Math.floor(((event.clientY - box.top) / box.height) * y.length);
  const iy = y[0] > y[y.length - 1] ? row : y.length - 1 - row;
  return ix >= 0 && iy >= 0 && ix < x.length && iy < y.length ? [ix, iy] : null;
}

function connectControls() {
  $("controls").onsubmit = (event) => event.preventDefault();
  $("date").min = iso(dates[0]);
  $("date").max = iso(dates[dates.length - 1]);
  $("date").onchange = () => {
    const chosen = Date.parse($("date").value);
    if (!Number.isNaN(chosen)) showDay(nearest(dates, chosen + DAY / 2)).catch(report);
  };
  $("previous").onclick = () => showDay(shownDay - 1).catch(report);
  $("next").onclick = () => showDay(shownDay + 1).catch(report);
  $("map").onclick = (event) => {
    const cell = cellUnder(event);
    if (cell) showPlace(...cell).catch(report);
  };
  $("map").onpointermove = (event) => {
    const cell = shownMap && cellUnder(event);
    if (!cell) return;
    const value = shownMap(...cell);
    $("map-hover").textContent = Number.isNaN(value) ? "No data here" : `${value.toFixed(1)} mm at easting ${x[cell[0]]}, northing ${y[cell[1]]}`;
  };
  $("place").onsubmit = (event) => {
    event.preventDefault();
    showPlace(nearest(x, Number($("easting").value)), nearest(y, Number($("northing").value))).catch(report);
  };
}

async function start() {
  setStatus("Reading the description of the data…");
  const [mapGroup, seriesGroup] = [STORES.maps, STORES.series].map((url) => zarr.root(new CountingStore(url)));
  const open = (group, name) => zarr.open(group.resolve(name), { kind: "array" });
  // The coordinates come from the series copy, where time is stored in one piece.
  let time;
  [maps, series, time, x, y] = await Promise.all([
    open(mapGroup, VARIABLE), open(seriesGroup, VARIABLE), open(seriesGroup, "time"), open(seriesGroup, X), open(seriesGroup, Y),
  ]);
  const [timeValues, xValues, yValues] = await Promise.all([time, x, y].map((array) => zarr.get(array)));
  x = Array.from(xValues.data, Number);
  y = Array.from(yValues.data, Number);
  dates = decodeTimes(timeValues.data, time.attrs.units);

  drawLegend();
  connectControls();
  await showDay(nearest(dates, Date.parse(FIRST_VIEW) + DAY / 2));
  await showPlace(nearest(x, Number($("easting").value)), nearest(y, Number($("northing").value)));
}

start().catch(report);

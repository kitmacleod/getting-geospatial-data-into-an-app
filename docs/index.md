---
layout: default
title: Getting geospatial data into an app
---

# Getting geospatial data into an app

This guide is for scientists who know their data but have not built a web application. It covers one decision: how the data gets from your files to the person looking at the screen. It covers gridded data, such as climate records, model output and satellite images.

*Prices and software versions were checked in December 2026.*

## The short version

Your files are probably too big to send to someone's phone or laptop. So every application sends only the piece each person asks for. The main decision is who cuts out that piece. There are four choices, simplest first:

1. **You do it in advance.** Make the maps or small files once and put them online. Choose this if you can list everything people will want to see.
2. **The person's web browser does it.** Store the data online in small pieces, and the web page fetches only the ones it needs. Choose this if the data can be public and people want to explore it.
3. **A program you run does it.** It sits between the data and the web page, and answers each request. Choose this if the data is private or results must be calculated on request.
4. **A company does it for you.** Choose this if you need option 3 but have nobody to look after it.

Pick the first one that does the job, because each step down adds more to run or pay for.

Then think about how the data is cut up. Pieces that make a map quick to load make a graph over time slow, and the reverse. If your application needs both, plan to store the data twice.

## See it working

[**UK daily rainfall**](apps/rainfall/) is a small application built with option 2. You pick a day to see a map, then click the map to see a year of rainfall at that place. It lists every piece of data your browser fetches: about 0.2 MB for a map and 0.3 MB for a graph.

It holds one year, 2024, of rainfall from [HadUK-Grid](https://catalogue.ceda.ac.uk/uuid/789b3065d74a4c948ab05d33556c86d0/), the Met Office's 1 km climate record for the UK. This guide uses the same dataset as its example throughout.

## Words you will meet

| Word | Meaning |
| --- | --- |
| **Chunk** | One of the pieces a dataset is cut into. It is the smallest amount that can be fetched. |
| **Zarr** | A format that stores a dataset as many separate chunks, so a program can fetch a few of them over the internet. |
| **Object storage** | Online storage where every file has its own web address. Amazon S3 is the best-known example, and JASMIN has one for UK environmental science. |
| **Server** | A computer that is always on, running a program that answers requests. |
| **Tile** | A small square picture. Web maps are made of many tiles placed side by side. |

## Answer these before choosing a tool

The first three answers settle most designs.

| Question | Why it matters |
| --- | --- |
| What will people do most: look at a map, see a graph over time, or download part of the data? | Each reads the data in a different direction, so each wants different chunks. |
| How are your files chunked now? | If one chunk is huge, someone who wants a single value still has to download all of it. |
| Who will keep it running in two years? | Files in storage need almost no care. A server needs updates, and someone to fix it when it stops. |
| Can the data be public? | A web page can read public files directly. Private data needs something that checks who is asking. |
| What grid is it on? | Latitude and longitude grids and national grids work with most tools. Curved or irregular model grids narrow the choice. |
| Do people need the numbers, or just a picture? | Pictures are small, but nobody can click one to read a value. |
| How often does new data arrive? | A finished record can be prepared once. A daily forecast needs an update step that never shows people half a dataset. |

## The four options

![Decision diagram. If you can list every view in advance, use ready-made files. If the data is public and on a regular grid, let the browser read it. If your team can look after a server, run your own. Otherwise use a managed service.](images/four-options.svg)

Applications often mix these. For example, ready-made pictures can show the overview while the browser fetches numbers for a graph.

| Option | Good when | Main drawback | Where to start |
| --- | --- | --- | --- |
| **1. Ready-made files** | There are few views, and they are fixed | Every new date, variable or colour scale means making more files | Images, small CSV files, or [PMTiles](https://docs.protomaps.com/pmtiles/), which holds a whole zoomable map in one file |
| **2. Browser reads the data** | People explore public data | The tools are young, and large chunks make people wait | [zarrita.js](https://github.com/manzt/zarrita.js/) to read Zarr, plus a map tool from the list below |
| **3. Your own server** | The data is private, the grid is irregular, or results are calculated on request | You run it, protect it and pay for it | [TiTiler or Xpublish](https://developmentseed.org/datacube-guide/latest/visualization/ecosystem-comparison.html) |
| **4. Managed service** | You need a server but cannot run one | You pay for it and depend on the supplier | [Earthmover Flux](https://www.earthmover.io/blog/announcing-flux/) |

A Python dashboard, such as Panel or Streamlit, is a good first version for a few colleagues. It counts as option 3, because Python has to keep running somewhere.

### Choosing a map tool for option 2

zarrita.js reads the numbers but does not draw them. The [Development Seed Datacube Guide](https://developmentseed.org/datacube-guide/latest/visualization/client-side-comparison.html) compares the tools that do:

- **zarr-layer** adds your data to a MapLibre or Mapbox map, with streets and place names underneath.
- **deck.gl-raster** does the same for maps built with deck.gl. It reads only version 3 of Zarr.
- **GridLook** displays climate model output on its original grid, including HEALPix and ICON.
- **Browzarr** is a ready-made viewer, for when you do not need your own application.

You may not need any of them. The rainfall example colours one square per grid cell on a blank background.

**Check the map projection.** Most web maps use a projection called Web Mercator. HadUK-Grid uses the British National Grid, so it has to be converted before it lines up with a web map. zarr-layer and deck.gl-raster can both do this in the browser.

### Choosing a server for option 3

- **TiTiler** suits satellite images and regular grids. It comes with ready-made packages and examples for running it on Amazon's cloud.
- **Xpublish** suits ocean and climate models on irregular grids. It can return numbers as well as pictures. It takes more work to set up.

## Preparing your data

How the data is chunked usually matters more than the file format.

### Why maps and graphs need different chunks

Each day of [HadUK-Grid](https://catalogue.ceda.ac.uk/uuid/789b3065d74a4c948ab05d33556c86d0/) rainfall is a grid of 1,450 × 900 cells. UKCEH has made [two public Zarr copies](https://github.com/NERC-CEH/fdri-gridded-notebooks) of the daily record from 1891 to 2024, one for maps and one for graphs. They were made for Python and R notebooks. The rainfall example uses smaller chunks, made for a web page.

| Copy | One chunk holds | Size of one chunk | Downloaded, after compression |
| --- | --- | --- | --- |
| Notebook, for maps | The whole UK for 7 days | 73 MB | 13 MB |
| Notebook, for graphs | A 10 km square for all 134 years | 39 MB | 24 MB |
| Web page, for maps | The whole UK for 1 day | 2.6 MB | About 0.2 MB |
| Web page, for graphs | A 50 km square for 1 year | 1.8 MB | About 0.3 MB |

The downloads are for the chunks we tested, and other days and places will differ. Three things stand out:

- **Using the wrong copy is hopeless.** To graph one place for all years from the notebook map copy, you would have to read the entire dataset, 511 GB before compression.
- **Chunks that suit a notebook can be too big for a web page.** Waiting a few seconds is fine in Python. It feels broken on a phone.
- **Rounding helps a lot.** The web page copy stores rainfall to the nearest 0.1 mm, which takes 2 bytes per value instead of 8. Decide how much precision your users need.

The [script that made the web page copy](https://github.com/kitmacleod/getting-geospatial-data-into-an-app/blob/main/scripts/make_rainfall_copy.py) is short, and you can adapt it.

### Starting from a folder of NetCDF files

HadUK-Grid is 9,910 NetCDF files, 463 GB in all. You do not need to convert everything. Work down this list, and stop when it is fast enough.

1. **Choose one variable** and one thing people will do with it.
2. **Look at the chunks.** `ncdump -hs file.nc` lists them. Check an old file and a new one, because they may differ.
3. **Try an index.** [VirtualiZarr](https://virtualizarr.readthedocs.io/en/latest/explanation/faq.html) records where each chunk sits inside your files, so thousands of them open as one dataset without being copied. [Icechunk](https://icechunk.io/en/latest/arraylake/) stores that index.
4. **Rewrite as Zarr** if the chunks are the wrong shape. An index [cannot change them](https://guide.cloudnativegeo.org/zarr/virtual-zarr.html).
5. **Add zoomed-out copies** if the grid is too large to send whole. These are called overviews or pyramids.

Changing the format alone may gain little. A [2026 study](https://gmd.copernicus.org/articles/19/1519/2026/) judged that converting NetCDF-4 to Zarr for the cloud was not justified by speed. The gain comes from changing the chunks.

An index has limits, so check these first:

- The files must be somewhere your application can reach. CEDA asks people to log in, so a public web page cannot read HadUK-Grid from there. The licence allows you to host a copy if you credit the source.
- Every file must use the same chunk shape, compression and number type for a variable.
- Files that pack numbers with different `scale_factor` or `add_offset` values can give wrong results with no error message. Compare some values with the originals.
- Files that were compressed whole, such as `.nc.gz`, will not work.
- If the original files move or change, the index breaks.

### Which format to write

| Your data | Write it as | Why |
| --- | --- | --- |
| A grid with time, depth or several model runs | Zarr | It is made for data with many dimensions |
| The same, but updated often | Zarr inside Icechunk | Each update appears all at once, and you can go back to earlier versions |
| Separate satellite images | Cloud-Optimized GeoTIFF (COG) | [Images that do not line up gain little from Zarr](https://guide.cloudnativegeo.org/cookbooks/zarr-stac-report/data-producers) |

Icechunk is free and open source. Earthmover, the company behind it, also sells a hosting service, but you [do not need that service](https://icechunk.io/en/latest/arraylake/) to use it.

## Making it fast enough

- **Aim for chunks of 1 to 8 MB** before compression. NASA's tests suggest [8 MB or less](https://nasa-impact.github.io/zarr-visualization-report/approaches/tiling/recommendations.html) to draw a map tile within 0.3 seconds, and the Zarr developers suggest [at least 1 MB](https://zarr.readthedocs.io/en/stable/user-guide/performance/).
- **Add zoomed-out copies** once a single full map is larger than about 16 MB, from the same NASA report. One HadUK-Grid map at 1 km is under 3 MB in the example, so it does not need them.
- **Keep the time and position lists whole.** Splitting them into chunks slows down opening the dataset.
- **Avoid millions of tiny files.** Zarr version 3 can pack many chunks into one file, a feature called sharding.
- **Test on a phone** and on home broadband. Your institution's network will flatter you.

## Putting it online

### Check these first

- **Can a web page read the files?** Browsers block a web page from reading files on another site unless that site allows it. The setting is called CORS. Data that opens in Python can still fail in a web page. This happened with the notebook copies of HadUK-Grid: when we tested them in December 2026, they opened in Python but the browser refused to read them. Only the owner of the storage can change the setting, so test this early.
- **Can part of a file be fetched?** Icechunk, PMTiles and COG need this. The setting is called range requests, and most object storage supports it.
- **Are any passwords or keys in the web page?** Anyone can read them there. Private data needs option 3 or 4, or web links that expire.

### What it costs

The charge that surprises people is for data leaving the storage, called egress.

| Where the data is stored | Cost to send 1 TB to users in a month | Notes |
| --- | --- | --- |
| Amazon S3 | About $81 | [First 100 GB free, then $0.09 per GB](https://www.cloudflare.com/learning/cloud/what-is-aws-data-transfer-pricing/); varies by region |
| Cloudflare R2 | $0 | Storage costs [$0.0185 per GB a month](https://developers.cloudflare.com/r2/pricing/), plus small charges per request |
| AWS Open Data programme | $0 to you | [Pays for storage and egress](https://aws.amazon.com/opendata/faqs/) if your dataset is accepted and open for any use |
| Earthmover free plan | $0 within its limits | [10 GB of storage and 50 compute credits a month](https://docs.earthmover.io/changelog) |

If you work in UK environmental science, ask JASMIN about its object storage first, and ask whether web pages will be allowed to read it. [Source Cooperative](https://docs.source.coop/infrastructure) also hosts open data and allows web pages to read it, but ask about size limits.

For a small dataset, you can keep the data beside the web page. The rainfall example takes 82 MB and is designed to run on GitHub Pages, which is free for public projects and allows [sites up to 1 GB and about 100 GB of downloads a month](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

To estimate your own cost, multiply visits per month by the data each visit downloads. Option 2 sends numbers, which are usually larger than pictures.

## Do you need STAC?

STAC is a standard way to describe datasets so that people and programs can find them. It is a catalogue. It does not deliver the data, so you still need one of the four options.

| Your data | Use STAC? |
| --- | --- |
| Many satellite images from different places and dates | Yes. The application searches the catalogue, then opens only the images that match. |
| Many separate Zarr datasets | Yes. People can filter by area and date before opening anything. |
| One large dataset, such as HadUK-Grid | Not to make the application work. [One catalogue entry](https://guide.cloudnativegeo.org/cookbooks/zarr-stac-report/data-consumers) helps other people find it. |

## Example designs

Only the first of these has been built. The others are suggested starting points.

| Application | Suggested design | Think again if |
| --- | --- | --- |
| UK rainfall: a map, and a graph for any place | Option 2, with one Zarr copy for maps and one for graphs. [See it working](apps/rainfall/). | The data cannot be public |
| A report with twelve monthly climate maps | Option 1, with images and a small CSV file | Readers ask for values where they live |
| Flood extent from thousands of satellite images | Option 3, with COG files, a STAC catalogue and TiTiler | There are only a few floods, so ready-made maps would do |
| Daily coastal forecast on an irregular grid | Option 3 with Xpublish, or option 4. Store each forecast with Icechunk. | Moving the data to a regular grid is acceptable, which allows option 2 |

## Where to learn more

- [Cloud-Optimized Geospatial Formats Guide](https://guide.cloudnativegeo.org/): choosing a file format in depth.
- [Development Seed Datacube Guide](https://developmentseed.org/datacube-guide/latest/visualization/overview.html): map tools and servers compared, and chunking mistakes to avoid. Written for developers.
- [FDRI gridded data notebooks](https://github.com/NERC-CEH/fdri-gridded-notebooks): opening HadUK-Grid and other UK datasets in Python and R.
- [Earthmover documentation](https://docs.earthmover.io/compute/tiles.md): connecting a map to its service.

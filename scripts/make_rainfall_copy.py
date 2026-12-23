"""Make the small copy of HadUK-Grid daily rainfall that the example page reads.

It takes one year from the public copy made for the FDRI gridded data notebooks and saves it twice, cut two ways:
  maps.zarr    one chunk per day, holding the whole UK
  series.zarr  one chunk per 50 km x 50 km square, holding the whole year

Values are rounded to 0.1 mm and saved as whole numbers (tenths of a millimetre),
which take 2 bytes each instead of 8.

    pip install "zarr>=3" fsspec aiohttp
    python scripts/make_rainfall_copy.py 2024
"""

import sys
from pathlib import Path

import numpy as np
import zarr
from zarr.codecs import BloscCodec

SOURCE = (
    "https://fdri-o.s3-ext.jc.rl.ac.uk/hadukgrid-rainfall-timechunk/"
    "hadukgrid_rainfall_week_chunks_all.zarr"
)
OUTPUT = Path(__file__).parent.parent / "apps/rainfall/data"
MISSING = -32768
X, Y = "projection_x_coordinate", "projection_y_coordinate"

year = int(sys.argv[1]) if len(sys.argv) > 1 else 2024
# trust_env lets this work behind an institution's web proxy.
source = zarr.open_group(
    SOURCE, mode="r", zarr_format=2, storage_options={"client_kwargs": {"trust_env": True}}
)

time = source["time"]
units = time.attrs["units"]
if units != "hours since 1800-01-01":
    raise SystemExit(f"Unexpected time units: {units}")
hours = time[:]
dates = np.datetime64("1800-01-01T00") + hours.astype("timedelta64[h]")
wanted = np.flatnonzero(dates.astype("datetime64[Y]") == np.datetime64(str(year)))
if len(wanted) not in (365, 366):
    raise SystemExit(f"{year} is not complete in the source: found {len(wanted)} days")
first, last = wanted[0], wanted[-1] + 1

print(f"Reading {len(wanted)} days. This downloads about 650 MB.")
rainfall = source["rainfall"][first:last]
missing = ~(np.abs(rainfall) < 1e19)  # the source marks sea as 1e20
packed = np.where(missing, MISSING, np.round(np.where(missing, 0, rainfall) * 10)).astype("int16")

compressor = BloscCodec(cname="zstd", clevel=7, shuffle="bitshuffle")
for name, chunks in {"maps": (1, *packed.shape[1:]), "series": (len(packed), 50, 50)}.items():
    group = zarr.open_group(OUTPUT / f"{name}.zarr", mode="w", zarr_format=3)
    group.attrs.update(
        title=f"HadUK-Grid daily rainfall for {year}, rounded to 0.1 mm",
        source=SOURCE,
        licence="Open Government Licence v3.0",
        attribution="Contains Met Office HadUK-Grid data",
    )
    array = group.create_array(
        "rainfall", shape=packed.shape, chunks=chunks, dtype="int16",
        fill_value=MISSING, compressors=compressor, dimension_names=["time", Y, X],
    )
    array.attrs.update(units="mm", scale_factor=0.1, _FillValue=MISSING)
    array[:] = packed
    for coordinate, values in {"time": hours[first:last], X: source[X][:], Y: source[Y][:]}.items():
        copy = group.create_array(coordinate, shape=values.shape, chunks=values.shape, dtype=values.dtype, dimension_names=[coordinate])
        copy.attrs.update({k: v for k, v in source[coordinate].attrs.items() if k not in ("_ARRAY_DIMENSIONS", "bounds")})
        copy[:] = values

print(f"Saved to {OUTPUT}")

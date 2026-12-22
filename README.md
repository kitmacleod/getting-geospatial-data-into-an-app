# Getting geospatial data into an app

A decision guide for scientists who know their gridded data but are new to web applications, with small working examples.

- **[Read the guide](docs/index.md)**
- **[UK daily rainfall example](docs/apps/rainfall/)**: a web page that reads HadUK-Grid rainfall straight from object storage, with no server program.

## Run the example on your computer

You need Python. No other installation is required.

```
git clone https://github.com/kitmacleod/getting-geospatial-data-into-an-app
cd getting-geospatial-data-into-an-app
python -m http.server 8000 --directory docs
```

Then open <http://localhost:8000/apps/rainfall/> in a web browser.

To use your own data, change the addresses at the top of [app.js](docs/apps/rainfall/app.js). It expects two Zarr copies of one variable, stored as time, y, x: one whose chunks hold the whole map, and one whose chunks hold a long record for a small area.

## Licences

The code and guide use the [MIT License](LICENSE). The bundled copy of zarrita.js has [its own licence file](docs/apps/rainfall/vendor/LICENSE.txt). HadUK-Grid data is from the Met Office, under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

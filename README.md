# Spaceship: a fly-through of the DESI galaxy map

A browser viewer for about 6 million galaxies and quasars from the DESI
(Dark Energy Spectroscopic Instrument) clustering catalogues. Each object is
placed at its real 3D position, worked out from its sky position and redshift.
You can orbit the whole map or fly through it with a spaceship-style HUD.

Built with [three.js](https://threejs.org/), with no build step: `public/` is a
static site.

## Controls

| Key | Action |
| --- | --- |
| `M` | Switch between orbit mode (mouse) and fly mode (keyboard) |
| `W` `S` | Fly forward / back |
| `A` `D` `R` `F` | Move left / right / up / down |
| `▲` `▼` `◀` `▶` | Pitch and yaw |
| `Q` `E` | Roll |
| `1`–`9`, `0` | Flight speed (0 is fastest) |
| `C` | Colour galaxies by type |
| `−` `+` | Darker / brighter |
| `P` | Hide the help panel |

Colours: BGS (bright nearby galaxies) orange, LRG (luminous red galaxies) red,
ELG (emission-line galaxies) green, QSO (quasars) purple.

The fly-mode HUD shows the speed, a top-down map of the survey, your position
on the sky (RA/Dec) as seen from Earth, and the redshift and comoving distance
of your position.

On phones only orbit mode is available; tap the panel to toggle colours.

Galaxies are drawn so that the picture looks the same on any screen (Retina or
not, any window size or browser); see `public/js/galaxyRenderer.js`.

## Running locally

The galaxy file, `public/data/galaxies.json.gz` (about 38 MB), is not in the
repository. Generate it (see below) or copy it in, then serve `public/`:

```bash
python3 -m http.server --directory public 8000
```

and open http://localhost:8000. Opening `index.html` straight from disk does not
work, because the page loads its data with `fetch`.

## Generating the data

`py/parse_galaxies.py` reads the DESI DR1 large-scale-structure clustering
catalogues (`*_clustering.dat.fits`, listed at the top of the script) from
`data/fits/`. These are public; see the
[DESI data documentation](https://data.desi.lbl.gov/doc/) for where to download
them. The script then writes:

- `public/data/galaxies.json.gz`: `[x, y, z, type]` per object, in Mpc
- `public/data/comoving_distances.json`: the distance-to-redshift table used by the HUD
- `public/images/xy_plane.png` and `public/images/radec_plane.png`: the HUD maps

```bash
pip install -r py/requirements.txt
```

```bash
python3 py/parse_galaxies.py
```

Distances use the Planck 2018 cosmology from astropy. The viewer scales
positions by `h = 0.7` for display; the HUD converts back and shows Mpc.

## Deploying

Any static host works: publish the `public/` folder, including the galaxy file.
The Firebase config files (`firebase.json`, `.firebaserc`) are gitignored, so
deploying with Firebase Hosting needs your local copy of them.

## Credits

Galaxy data from the DESI collaboration's public Data Release 1. If you publish
or present this, follow DESI's data acknowledgment guidelines.

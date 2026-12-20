"""Build the data files the viewer loads from the DESI clustering catalogues.

Reads the FITS files listed below from data/fits/ (relative to the repository root)
and writes:
    public/data/galaxies.json.gz       galaxy positions, [x, y, z, tracer] in Mpc
    public/data/comoving_distances.json  comoving distance (Mpc) -> redshift table
    public/images/xy_plane.png          density map for the top-down minimap
    public/images/radec_plane.png       density map for the RA/Dec sky chart

Run from anywhere:  python py/parse_galaxies.py
"""

from pathlib import Path
import json, gzip

import numpy as np

import matplotlib
matplotlib.use('Agg')
import matplotlib as mpl
import matplotlib.pyplot as plt

import astropy.io.fits
import astropy.coordinates
import astropy.cosmology
import astropy.units as u

ROOT = Path(__file__).resolve().parent.parent
FITS_DIR = ROOT / 'data' / 'fits'
PUBLIC = ROOT / 'public'

files = [
    'BGS_BRIGHT-21.5_NGC_clustering.dat.fits',
    'BGS_BRIGHT-21.5_SGC_clustering.dat.fits',
    'LRG_NGC_clustering.dat.fits',
    'LRG_SGC_clustering.dat.fits',
    'ELG_LOPnotqso_NGC_clustering.dat.fits',
    'ELG_LOPnotqso_SGC_clustering.dat.fits',
    'QSO_NGC_clustering.dat.fits',
    'QSO_SGC_clustering.dat.fits',
]

# 0 = BGS, 1 = LRG, 2 = ELG, 3 = QSO (must match color_code in public/js/main.js)
tracers = [0,0,1,1,2,2,3,3]

xyz = []
radecz = []

for filename, tracer in zip(files, tracers):
    with astropy.io.fits.open(FITS_DIR / filename) as hdulist:
        data = hdulist[1].data

    coordinates = astropy.coordinates.SkyCoord(
        ra=data['RA']*u.degree,
        dec=data['DEC']*u.degree,
        distance=astropy.cosmology.Planck18.comoving_distance(data['Z']),  # already in Mpc
        frame='icrs'
    ).cartesian

    xyz.append(np.array([
        coordinates.x.to_value(u.Mpc),
        coordinates.y.to_value(u.Mpc),
        coordinates.z.to_value(u.Mpc),
        np.ones(len(data))*tracer,
    ]))

    radecz.append(np.array([
        data['RA'],
        data['DEC'],
        data['Z'],
        np.ones(len(data))*tracer,
    ]))

xyz = np.concatenate(xyz, axis=1).T
radecz = np.concatenate(radecz, axis=1).T

json_output = json.dumps(np.round(xyz).astype(int).tolist(), separators=(',', ':'))

(PUBLIC / 'data').mkdir(parents=True, exist_ok=True)
with gzip.open(PUBLIC / 'data' / 'galaxies.json.gz', 'wb') as f:
    f.write(json_output.encode())

# Plotting x,y,z plane for minimap

color = 200,200,255
color = np.array(color)/255

cmap = mpl.colors.LinearSegmentedColormap.from_list(
    'transparent_to_white',
    [(*color, 0), (*color, 1)]
)

fig, ax = plt.subplots()

ax.hist2d(xyz[:,0], xyz[:,1], bins=1000, cmap=cmap);
ax.set_aspect(1)

ax.set_axis_off()
plt.subplots_adjust(left=0, right=1, top=1, bottom=0)
ax.set_ylim(-6000, 6000)
ax.set_xlim(-6000, 6000)

fig.patch.set_alpha(0.0)

plt.savefig(PUBLIC / 'images' / 'xy_plane.png', bbox_inches='tight', pad_inches=0, dpi=150, transparent=True)

# Plotting ra,dec plane for minimap

fig, ax = plt.subplots()

ax.hist2d((270+radecz[:,0])%360, radecz[:,1], bins=1000, cmap=cmap, range=((0,360), (-40,90)));
ax.set_aspect(1/np.cos(np.deg2rad(30)))

ax.set_axis_off()
plt.subplots_adjust(left=0, right=1, top=1, bottom=0)

fig.patch.set_alpha(0.0)

plt.savefig(PUBLIC / 'images' / 'radec_plane.png', bbox_inches='tight', pad_inches=0, dpi=150, transparent=True)

z = np.geomspace(1e-6, 6, 1000)
r = astropy.cosmology.Planck18.comoving_distance(z).value

json_output = json.dumps(np.array([r,z]).T.tolist(), separators=(',', ':'))
with open(PUBLIC / 'data' / 'comoving_distances.json', 'w') as f:
    f.write(json_output)

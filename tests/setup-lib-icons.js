// The icon library (core/lib-icons.js, Fred's fchabot-assets custom icons): the suite never reads it over the network --
// every icon is the app's backup (vendor/icon-backup.js), as a page with no network shows it. A test of the library read
// itself makes its own instance (vendor/icon-loader.js createIcons) with a stubbed fetch.
import { setLibIconsUrl } from '../bspline-frame-builder/b-spline-gen/html/core/lib-icons.js';

setLibIconsUrl(null);

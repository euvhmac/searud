// The four candidates that are NOT the default pair. They load only with this module, which only
// the /design-system route imports (the route is split by code), so the title screen downloads
// just the two fonts of styles/fonts.css. index.css declares every subset with unicode-range and
// the browser fetches the latin one for Portuguese text.
import '@fontsource/pirata-one/index.css';
import '@fontsource/unifrakturcook/index.css';
import '@fontsource-variable/eb-garamond/index.css';
import '@fontsource-variable/crimson-pro/index.css';

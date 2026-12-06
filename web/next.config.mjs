// Static export: the web container is just static files behind nginx (tiny idle footprint, no Node server).
/** @type {import('next').NextConfig} */
// trailingSlash: export writes dashboard/index.html so nginx serves /dashboard/ (no 403).
export default { output: 'export', trailingSlash: true, images: { unoptimized: true } };

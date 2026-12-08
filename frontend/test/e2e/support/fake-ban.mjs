import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 3101);

const ADDRESS = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [4.8357, 45.764] },
    properties: { label: '10 Rue de la République 69002 Lyon', city: 'Lyon', postcode: '69002' },
};

createServer((req, res) => {
    const { pathname } = new URL(req.url, `http://localhost:${port}`);
    if (pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
    }
    if (pathname === '/search/') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ type: 'FeatureCollection', features: [ADDRESS] }));
        return;
    }
    res.writeHead(404);
    res.end();
}).listen(port, () => console.log(`Faux service BAN sur le port ${port}`));
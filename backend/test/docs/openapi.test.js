import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import router, { mounts } from '../../src/routes/index.js';
import { buildOpenApiDocument } from '../../src/docs/openapi.js';

const document = buildOpenApiDocument();

function toOpenApiPath(prefix, path) {
    const full = path === '/' && prefix ? prefix : `${prefix}${path}`;
    return full.replace(/:(\w+)/g, '{$1}');
}

function routesOf(stack, prefix) {
    return stack
        .filter(layer => layer.route)
        .flatMap(layer => Object.keys(layer.route.methods).map(method => ({
            key: `${method.toUpperCase()} ${toOpenApiPath(prefix, layer.route.path)}`,
            handler: layer.route.stack.at(-1).handle.name,
        })));
}

const expressRoutes = [
    ...routesOf(router.stack, ''),
    ...mounts.flatMap(([prefix, subRouter]) => routesOf(subRouter.stack, prefix)),
];

const documentedOperations = Object.entries(document.paths).flatMap(([path, operations]) =>
    Object.entries(operations).map(([method, operation]) => ({ key: `${method.toUpperCase()} ${path}`, operation })));

function collectRefs(value, refs = []) {
    if (Array.isArray(value)) value.forEach(item => collectRefs(item, refs));
    else if (value && typeof value === 'object') {
        if (typeof value.$ref === 'string') refs.push(value.$ref);
        Object.values(value).forEach(item => collectRefs(item, refs));
    }
    return refs;
}

describe('documentation OpenAPI', () => {
    it('documente chaque route Express, et seulement elles', () => {
        const expected = expressRoutes.map(route => route.key).sort();
        const documented = documentedOperations.map(({ key }) => key).sort();
        expect(documented).toEqual(expected);
    });

    it('associe chaque opération au contrôleur de sa route', () => {
        const handlers = Object.fromEntries(expressRoutes.map(route => [route.key, route.handler]));
        for (const { key, operation } of documentedOperations) {
            expect(operation.operationId, key).toBe(handlers[key]);
        }
    });

    it('donne à chaque opération un résumé, un tag déclaré et une réponse de succès', () => {
        const tags = new Set(document.tags.map(tag => tag.name));
        for (const { key, operation } of documentedOperations) {
            expect(operation.summary, key).toBeTruthy();
            expect(tags.has(operation.tags[0]), key).toBe(true);
            expect(Object.keys(operation.responses).some(code => code.startsWith('2')), key).toBe(true);
        }
    });

    it('ne contient aucune référence vers un composant absent', () => {
        const missing = collectRefs(document).filter(target => {
            const [, , section, name] = target.split('/');
            return !document.components[section]?.[name];
        });
        expect(missing).toEqual([]);
    });

    it('correspond au fichier openapi.json du dépôt (sinon lancer npm run openapi)', () => {
        const committed = JSON.parse(readFileSync(new URL('../../openapi.json', import.meta.url), 'utf8'));
        expect(committed).toEqual(JSON.parse(JSON.stringify(document)));
    });
});
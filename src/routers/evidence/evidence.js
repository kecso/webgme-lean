'use strict';

/**
 * Passes the evidence service's page and API on under the WebGME server's own address, so it opens
 * inside the client and behind WebGME's login. The webhook is not passed on.
 *
 *   config.rest.components.evidence = {src, mount: 'evidence', options: {url: 'http://127.0.0.1:8890'}}
 */

const express = require('express');

const router = express.Router();

function initialize(middlewareOpts) {
    const component = middlewareOpts.gmeConfig.rest.components.evidence;
    const serviceUrl = component.options.url;
    const logger = middlewareOpts.logger.fork('evidence');

    router.use(middlewareOpts.ensureAuthenticated);
    // The WebGME server has already parsed the body.

    router.use(async function (req, res) {
        // The page uses relative addresses, so it has to be opened with the closing slash.
        if (req.method === 'GET' && req.originalUrl.split('?')[0] === req.baseUrl) {
            res.redirect(req.baseUrl.split('/').pop() + '/' + req.originalUrl.slice(req.baseUrl.length));
            return;
        }
        const check = req.method === 'POST' && req.path === '/api/check';
        if (req.method !== 'GET' && !check) {
            res.sendStatus(404);
            return;
        }
        try {
            const answer = await fetch(serviceUrl + req.url, check ? {
                method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(req.body)
            } : {});
            res.status(answer.status);
            res.set('Content-Type', answer.headers.get('content-type') || 'text/plain');
            res.set('Cache-Control', 'no-cache');
            res.send(Buffer.from(await answer.arrayBuffer()));
        } catch (err) {
            logger.error(err.message);
            res.status(502).type('text').send('The evidence service is not running at ' + serviceUrl + '.');
        }
    });
}

module.exports = {
    initialize: initialize,
    router: router,
    start: callback => callback(),
    stop: callback => callback()
};

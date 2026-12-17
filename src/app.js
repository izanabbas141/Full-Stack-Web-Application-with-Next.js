const express = require('express');
const path = require('node:path');
const requestLogger = require('./middleware/requestLogger');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { health } = require('./controllers');

const app = express();
app.disable('x-powered-by');
app.use(requestLogger);
app.use(express.json({ limit: '100kb' }));
app.get('/health/live', health.live);
app.get('/health/ready', health.ready);
app.use('/api/v1', require('./routes'));
app.use(express.static(path.join(__dirname, '..', 'public'))); // socket-test.html
app.use(notFoundHandler);
app.use(errorHandler);
module.exports = app;

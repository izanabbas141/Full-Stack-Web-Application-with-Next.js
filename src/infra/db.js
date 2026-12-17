const mongoose = require('mongoose');
const cfg = require('../config');
module.exports = { connectMongo: () => mongoose.connect(cfg.mongoUri, { serverSelectionTimeoutMS: 5000 }) };

// Express 5: req.query is read-only, so parsed queries go to req.validQuery.
module.exports = (schema, src = 'body') => (req, res, next) => {
  const parsed = schema.parse(req[src]);
  if (src === 'query') req.validQuery = parsed; else req[src] = parsed;
  next();
};

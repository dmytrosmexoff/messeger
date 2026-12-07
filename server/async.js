// Оборачивает асинхронные обработчики Express, чтобы ошибки попадали в обработчик ошибок
function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { wrap };

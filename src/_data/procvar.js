// Секция главной «Как идёт работа». main: какой вариант стоит на сайте (b, a или c).
// PROCESS_VARIANTS=1 npm run build собирает просмотр: все три варианта и переключатель внизу экрана.
module.exports = () => ({ main: 'b', all: process.env.PROCESS_VARIANTS === '1' });

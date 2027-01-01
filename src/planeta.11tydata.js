// показ вариантов секции «Планета»: вопросы и заголовки берём у главной, чтобы страница была той же самой
const fs = require('fs'), path = require('path'), matter = require('gray-matter');
module.exports = () => { const d = matter(fs.readFileSync(path.join(__dirname, 'index.njk'), 'utf8')).data; return { title: d.title, description: d.description, ogTitle: d.ogTitle, faq: d.faq, layout: d.layout }; };

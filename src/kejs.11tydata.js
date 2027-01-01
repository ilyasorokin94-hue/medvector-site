// Страницы кейсов: заголовки, крошки и запрет поиска берутся из самого кейса (src/_data/kejsy.json).
module.exports = {
  eleventyComputed: {
    title: d => d.k && d.k.seoTitle,
    description: d => d.k && d.k.seoDescription,
    crumbs: d => d.k && [{ name: 'Кейсы', url: '/kejsy/' }, { name: d.k.city + ', ' + String(d.k.service).replace(/^(?!All)./, c => c.toLowerCase()), url: d.k.url }],
    sample: d => !!(d.k && d.k.sample),
    sitemap: d => !(d.k && d.k.sample),
    bodyClass: d => 'is-kejs' + (d.k && d.k.sample ? ' is-obrazec' : ''),
  },
};

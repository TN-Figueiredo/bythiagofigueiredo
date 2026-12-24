/** Categorias de post do blog (`blog_posts.category`): única fonte de rótulo e cor. */
export const BLOG_CATEGORY_META = [
  { id: 'bts',      labelPt: 'Behind the Scenes', labelEn: 'Behind the Scenes', color: '#c14513', colorDark: '#FF8240' },
  { id: 'stories',  labelPt: 'Histórias',         labelEn: 'Stories',            color: '#22b8d6', colorDark: '#3fcdea' },
  { id: 'building', labelPt: 'Construindo',        labelEn: 'Building',           color: '#22c55e', colorDark: '#3ad675' },
  { id: 'money',    labelPt: 'Dinheiro',           labelEn: 'Money',              color: '#a855f7', colorDark: '#c084fc' },
  { id: 'ai',       labelPt: 'AI Empire',          labelEn: 'AI Empire',          color: '#f59e0b', colorDark: '#ffb02e' },
  { id: 'control',  labelPt: 'Controle',           labelEn: 'Control',            color: '#a855f7', colorDark: '#c084fc' },
]

/** Rótulo da categoria no idioma da página; `null` para categoria desconhecida. */
export function categoryLabel(category: string | null, locale: 'en' | 'pt-BR'): string | null {
  const meta = BLOG_CATEGORY_META.find((c) => c.id === category)
  if (!meta) return null
  return locale === 'en' ? meta.labelEn : meta.labelPt
}

/**
 * Etiqueta do cartão de post: o nome da tag; sem ele (ou o genérico "Texto"), o rótulo da
 * categoria no idioma da página. Nunca o código cru: categoria desconhecida não tem etiqueta.
 */
export function postTagLabel(
  post: { tagName: string | null; category: string | null },
  locale: 'en' | 'pt-BR',
): string | null {
  if (post.tagName && post.tagName !== 'Texto') return post.tagName
  return categoryLabel(post.category, locale)
}

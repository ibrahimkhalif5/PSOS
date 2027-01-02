// Title area at the top of a page
export function PageHero({ eyebrow, title, highlight, copy }) {
  return (
    <section className="page-hero">
      <div className="container">
        <p className="eyebrow">{eyebrow}</p>
        <h1>
          {title}
          <br />
          <em>{highlight}</em>
        </h1>
        <p>{copy}</p>
      </div>
    </section>
  )
}

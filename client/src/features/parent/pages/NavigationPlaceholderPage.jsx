export default function NavigationPlaceholderPage({
  icon: Icon,
  title,
  description,
  unavailableMessage,
}) {
  return <div className="parent-subpage">
    <div className="parent-page-heading">
      <div>
        <p className="parent-eyebrow">YOUR FAMILY SPACE</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </div>
    <section className="parent-panel preference-panel" aria-labelledby="navigation-placeholder-title">
      <div className="preference-section-heading">
        <span className="preference-icon"><Icon size={18} aria-hidden="true" /></span>
        <div>
          <h2 id="navigation-placeholder-title">Not available yet</h2>
          <p>{unavailableMessage}</p>
        </div>
      </div>
    </section>
  </div>
}

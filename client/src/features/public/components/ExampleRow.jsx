// One example item
export function ExampleRow({ icon: Icon, initial, tone, title, detail }) {
  return (
    <div className="example-row">
      <span className={`example-icon is-${tone}`}>
        {Icon ? <Icon size={20} /> : initial}
      </span>
      <span>
        <b>{title}</b>
        <small>{detail}</small>
      </span>
    </div>
  )
}

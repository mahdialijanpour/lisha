function Block({ shape = 'line', width }) {
  return <span className={`skeleton-block skeleton-block--${shape}`} style={width && { width }} />;
}

function Lines({ widths = ['100%', '84%', '57%'] }) {
  return <div className="skeleton-lines">{widths.map((width, i) => <Block key={i} width={width} />)}</div>;
}

function Heading() {
  return (
    <div className="skeleton-heading">
      <Block width="84px" />
      <Block shape="title" width="56%" />
      <Block width="76%" />
    </div>
  );
}

function Fields() {
  return (
    <div className="skeleton-fields">
      <Block shape="field" />
      <Block shape="field" />
    </div>
  );
}

function Cards({ shape = 'photo', count = 3 }) {
  return <div className="skeleton-cards">
    {Array.from({ length: count }, (_, i) => <div className="skeleton-panel" key={i}>
      <Block shape={shape} />
      <Lines widths={['75%', '45%']} />
    </div>)}
  </div>;
}

function Rows() {
  return <div className="skeleton-panel skeleton-rows">
    {[0, 1, 2].map(i => <div className="skeleton-row" key={i}>
      <Block shape="thumb" /><Lines widths={['76%', '46%']} /><Block shape="pill" />
    </div>)}
  </div>;
}

function Form() {
  return <div className="skeleton-panel skeleton-form">
    <Heading /><Fields /><Block shape="button" />
  </div>;
}

function SkeletonContent({ variant }) {
  switch (variant) {
    case 'login':
      return <Form />;
    case 'dashboard':
      return <><Heading /><Cards shape="stat" /><Block shape="field" /><Rows /></>;
    case 'home':
    case 'product':
    case 'studio':
      return <div className="skeleton-columns">
        <div className="skeleton-panel skeleton-intro">
          <Heading />
          {variant !== 'home' && <Fields />}
          <Block shape="button" />
        </div>
        <Block shape="cover" />
      </div>;
    case 'cart':
    case 'checkout':
      return <div className="skeleton-columns skeleton-columns--checkout">
        {variant === 'cart' ? <Rows /> : <Form />}
        <div className="skeleton-panel skeleton-intro">
          <Block shape="title" width="65%" /><Lines /><Block shape="button" />
        </div>
      </div>;
    case 'products':
    case 'journal':
      return <><Heading /><Cards /></>;
    case 'reviews':
      return <Cards shape="stat" count={2} />;
    case 'list':
      return <Rows />;
    default:
      return <div className="skeleton-panel skeleton-article"><Heading /><Lines /><Lines widths={['96%', '73%', '48%']} /></div>;
  }
}

export function PageSkeleton({ label, variant = 'article' }) {
  return <div className={`skeleton skeleton--${variant}`}>
    <span className="skeleton-status" role="status">{label}</span>
    <div className="skeleton-content" aria-hidden="true"><SkeletonContent variant={variant} /></div>
  </div>;
}

export function SkeletonValue({ label = 'در حال دریافت اطلاعات', decorative = false }) {
  return <span className="skeleton-value">
    {!decorative && <span className="skeleton-status" role="status">{label}</span>}
    <span aria-hidden="true" className="skeleton-block skeleton-block--line" />
  </span>;
}

export function SkeletonMark() {
  return <span className="skeleton-mark skeleton-block" aria-hidden="true" />;
}

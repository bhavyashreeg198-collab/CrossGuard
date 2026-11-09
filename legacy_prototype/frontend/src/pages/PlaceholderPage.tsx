

interface Props {
  title: string;
  subtitle: string;
}

const PlaceholderPage: React.FC<Props> = ({ title, subtitle }) => {
  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
      </div>
      
      <div className="card" style={{ height: '400px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '16px' }}>
        <h2 style={{ color: 'var(--color-text-secondary)' }}>{title} Module</h2>
        <p style={{ color: 'var(--color-text-muted)' }}>This feature is currently under development.</p>
        <button className="btn btn-primary">Refresh Data</button>
      </div>
    </div>
  );
};

export default PlaceholderPage;

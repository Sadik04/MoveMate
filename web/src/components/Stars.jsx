// 1–5 star rating: buttons when editable, a read-only row otherwise (PB-14).
export default function Stars({ value = 0, onChange, size = 28, label = 'Rating' }) {
  const names = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  if (!onChange) {
    return (
      <span className="stars" role="img" aria-label={`${value} out of 5 stars`} style={{ fontSize: size }}>
        {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= Math.round(value) ? 'on' : ''}>★</span>)}
      </span>
    );
  }
  return (
    <div className="stars edit" role="radiogroup" aria-label={label} style={{ fontSize: size }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}: ${names[n - 1]}`}
          className={n <= value ? 'on' : ''} onClick={() => onChange(n)}>★</button>
      ))}
      {value > 0 && <small>{names[value - 1]}</small>}
    </div>
  );
}

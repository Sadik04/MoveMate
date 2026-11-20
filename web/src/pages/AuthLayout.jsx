// Two-column layout shared by the login and register pages.
export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <section className="auth-brand">
        <div className="brand-logo"><img src="/logo.png" alt="MoveMate — seamless relocation" /></div>
        <h2>Seamless relocation, one tap away.</h2>
        <ul>
          <li>Instant moving estimates</li>
          <li>Verified moving agencies</li>
          <li>Live truck tracking</li>
        </ul>
        <p className="brand-foot">Agency &amp; Super Admin dashboard · Customers and drivers can also use the mobile app.</p>
      </section>
      <section className="auth-form">{children}</section>
    </div>
  );
}

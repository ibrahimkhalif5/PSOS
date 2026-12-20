import { Link, useLocation } from 'react-router-dom'

export function TermsOfUseContent({ onPrivacyPolicyClick }) {
  const location = useLocation()
  const privacyLink = onPrivacyPolicyClick
    ? <button className="legal-policy-inline-button" type="button" onClick={onPrivacyPolicyClick}>Privacy Policy</button>
    : <Link to={{ pathname: '/privacy-policy', search: location.search }} state={location.state}>Privacy Policy</Link>
  return (
    <article className="legal-policy legal-policy--terms" aria-labelledby="terms-of-use-title">
      <h1 id="terms-of-use-title">Terms of Use</h1>

      <h2>1. Agreement to these terms</h2>
      <p>These Terms of Use ("Terms") are an agreement between you and ParentSOS Inc., which operates ParentsOS ("ParentsOS," "we," "us"). They cover the ParentsOS website and app. ParentsOS is an early version with limited features that we're testing with a small group of families.</p>
      <p>By creating an account or using ParentsOS, you agree to these Terms and confirm that you have read our {privacyLink}. If you don't agree, please don't use ParentsOS.</p>

      <h2>2. Your account</h2>
      <p><strong>Age.</strong> You must be 18 or older to create an account.</p>
      <p><strong>Accurate information.</strong> Give us accurate details when you sign up.</p>
      <p><strong>One person per account.</strong> Each account belongs to one adult.</p>
      <p><strong>Security.</strong> Keep your password private. You're responsible for activity under your account. If you think someone else has used it, email us at <a href="mailto:contact@parentsos.ai">contact@parentsos.ai</a>.</p>

      <h2>3. What ParentsOS does, and what it doesn't</h2>
      <p>ParentsOS currently supports account and household management, optional Gmail and Google Calendar connections, and selected-calendar event access. Features may be limited or unavailable in this early version.</p>
      <p><strong>Check your original information.</strong> ParentsOS does not currently analyze email message contents to identify deadlines or create family summaries. Check your original emails and calendar events for important details. You remain responsible for your family's plans and decisions.</p>
      <p><strong>You confirm before anything changes.</strong> ParentsOS won't add or change anything in your calendar until you confirm.</p>
      <p><strong>Not professional advice.</strong> Nothing in ParentsOS is medical, legal, financial, educational or childcare advice. For health, money or safety matters, rely on the original source and the right professional.</p>
      <p><strong>Not for emergencies.</strong> Don't rely on ParentsOS for urgent or safety-critical matters. In an emergency, call 911.</p>

      <h2>4. Information you add and connect</h2>
      <p><strong>Information you add.</strong> You can type or paste in details yourself, such as activities, appointments, tasks and messages from texts or group chats.</p>
      <p><strong>Connecting is your choice.</strong> You can connect Gmail or Google Calendar. Google shows the permissions requested, and nothing is connected unless you approve them. You can disconnect these accounts in ParentsOS settings or in your Google account.</p>
      <p><strong>What connected accounts do.</strong> Gmail connections support sender and label discovery; ParentsOS does not analyze message bodies or generate summaries. Google Calendar lets you view selected events. Calendar changes require separate permission and your confirmation. Our {privacyLink} explains this in more detail.</p>
      <p><strong>Google user data.</strong> ParentsOS's use and transfer of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
      <p><strong>Information about other people.</strong> Only add information about your children, partner, parents or others you care for that you have the right to share, for example as their parent, guardian or caregiver.</p>
      <p><strong>Children don't use ParentsOS directly.</strong> Accounts are for adults. We use information about children only to provide ParentsOS to you.</p>

      <h2>5. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>use ParentsOS for anything illegal, harmful or fraudulent;</li>
        <li>connect an email or calendar account that you don't own or aren't authorized to use;</li>
        <li>add content that infringes someone else's rights or contains malware;</li>
        <li>try to access other users' information or get around our security;</li>
        <li>copy, scrape, reverse engineer or resell ParentsOS, or use it to build a competing product; or</li>
        <li>overload, disrupt or interfere with ParentsOS.</li>
      </ul>

      <h2>6. Cost</h2>
      <p>ParentsOS is free during testing. If we introduce paid plans later, we'll tell you the price in advance, and you won't be charged unless you choose a paid plan.</p>

      <h2>7. Partners and other services</h2>
      <p><strong>Other services.</strong> Google and other services you connect have their own terms. We aren't responsible for their services, outages or changes.</p>

      <h2>8. Your content, your privacy and our rights</h2>
      <p><strong>Your content stays yours.</strong> "Your content" means the information you add or connect. We use it to provide the features available in ParentsOS, operate and support the app, and improve it, as our {privacyLink} describes. We don't sell your information or use it for advertising.</p>
      <p><strong>Privacy.</strong> Our {privacyLink} explains what we collect, why, how long we keep it and your choices.</p>
      <p><strong>Our rights.</strong> The ParentsOS name, logo, software and design belong to ParentSOS Inc. You may use ParentsOS for your own household while you follow these Terms.</p>
      <p><strong>Feedback.</strong> Your feedback helps shape ParentsOS. We may use your ideas and suggestions without owing you anything.</p>

      <h2>9. Early version and account deletion</h2>
      <p><strong>Early version.</strong> ParentsOS is still being built. Features may change, be limited or not always work as expected.</p>
      <p><strong>Delete your account.</strong> Start deletion in Account Settings. You may need to verify your identity. Deletion is unavailable while you have co-parent access to another household or while another adult has co-parent access to a household you own. Ask the primary owner to remove you, or remove the co-parent in Family settings, then try again.</p>
      <p>When an eligible deletion is confirmed, ParentsOS removes your account and related records it manages. Backup copies and information in your Google account are not deleted. Your deletion reason and any explanation are stored separately as feedback. Do not include sensitive or identifying details. For help accessing your account, email <a href="mailto:contact@parentsos.ai">contact@parentsos.ai</a>.</p>
      <p><strong>If we close an account.</strong> We may suspend or close an account that breaks these Terms or puts others at risk. Where it's reasonable, we'll tell you first.</p>

      <h2>10. Disclaimers and limits on liability</h2>
      <p><strong>As is.</strong> ParentsOS is provided "as is." We don't promise it will be error-free or always available, or that it will catch every date, deadline or conflict.</p>
      <p><strong>Limits on liability.</strong> To the extent the law allows, ParentsOS isn't responsible for losses that come from relying on it, such as missed deadlines, appointments or fees.</p>
      <p><strong>Your legal rights.</strong> Nothing in these Terms limits rights you have under consumer protection laws that can't be waived.</p>

      <h2>11. Governing law, changes and contact</h2>
      <p><strong>Governing law.</strong> These Terms are governed by the laws of Ontario and the federal laws of Canada that apply there.</p>
      <p><strong>Changes to these Terms.</strong> We may update these Terms. Review the current version on this page before using ParentsOS.</p>
      <p><strong>Contact us.</strong> Email <a href="mailto:contact@parentsos.ai">contact@parentsos.ai</a>.</p>
    </article>
  )
}

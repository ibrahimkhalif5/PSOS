// The one copy of the Privacy Policy wording. The page and the pop-up inside the app both show it.
export const privacySections = [
  {
    id: 'who-it-applies-to',
    title: 'Who this policy applies to',
    body: <p>This policy applies to adults (18 and older) who use ParentsOS.</p>,
  },
  {
    id: 'information-we-collect',
    title: 'Information we collect',
    body: (
      <p>
        We collect information you enter into ParentsOS to provide the features available
        in the app, manage your account and household, and support the service. We also
        collect basic technical information needed to run and fix the app. This includes:
      </p>
    ),
    list: [
      {
        name: 'Account information:',
        text: 'Your name, email address, your confirmation that you are 18 or older, and when you accepted this policy. If you sign up with an email and password, we store your password in a secure, scrambled form. If you sign in with Google, see section 5.',
      },
      {
        name: 'Family information:',
        text: 'Household members, schedules, activities, tasks and any other details you add.',
      },
      {
        name: 'Connected accounts:',
        text: 'If you connect Gmail, ParentsOS accesses sender and label information. If you connect Google Calendar, ParentsOS accesses events from calendars you select.',
      },
      {
        name: 'Feedback:',
        text: 'Your answers to surveys, interviews, bug reports and other comments about the app.',
      },
      {
        name: 'Technical information:',
        text: 'Basic device, browser, error and usage information needed to run and fix the app.',
      },
    ],
    bodyAfterList: (
      <p>
        To protect your family's privacy, we recommend using first names, nicknames or
        initials for family members, and not entering sensitive information such as health
        details, government ID numbers, or banking or payment information. Only add
        information about other people, such as your children or partner, that you have
        the right to share. We treat information about children with extra care and use it
        only to provide ParentsOS to you.
      </p>
    ),
  },
  {
    id: 'how-we-use-it',
    title: 'How we use your information',
    body: (
      <p>
        We use your information to provide the features available in ParentsOS, carry out
        requests you make in the app, operate and support the service, fix problems, and
        improve the product based on usage and feedback. We do not sell your information
        or use it for advertising.
      </p>
    ),
  },
  {
    id: 'who-can-see-it',
    title: 'Who can see your information',
    body: (
      <p>
        Your information can be accessed only by authorized ParentsOS staff who need it to
        operate and support the service, and who are required to keep it confidential. It
        is also handled by service providers that host and operate the app for us. Some of
        these service providers may store or process information outside Canada, where it
        may be accessed by the courts, law enforcement and national security authorities
        of that country. We may disclose information if the law requires it. Other
        ParentsOS users cannot see your personal information. If you share a household,
        accepted co-parents can access family information shared within that household. We
        don't share your information with partners.
      </p>
    ),
  },
  {
    id: 'google',
    title: 'Google accounts and connections',
    body: (
      <>
        <p>
          You can sign in with your Google account instead of creating a password. Google
          confirms who you are and shares basic profile details, such as your name and
          email address. We never see or store your Google password.
        </p>
        <p>
          You can connect Gmail or Google Calendar separately from signing in. Google
          shows the permissions requested, and nothing is connected unless you approve
          them. Signing in with Google alone does not connect Gmail or Calendar.
        </p>
        <p>
          Gmail connections support sender and label discovery. ParentsOS does not analyze
          message bodies or create family summaries. Google Calendar connections let you
          view selected events. Calendar changes require separate permission and your
          confirmation. We do not sell or share connected-account information with other
          users.
        </p>
        <p>
          You can disconnect Gmail or Google Calendar in ParentsOS settings or in your
          Google account. When you disconnect, ParentsOS stops accessing the connection
          and deletes the access keys stored for it.
        </p>
        <p>
          ParentsOS's use and transfer of information received from Google APIs will
          adhere to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security and retention',
    body: (
      <>
        <p>
          We use reasonable safeguards to protect your information, but no online service
          is completely secure. If a security breach creates a real risk of significant
          harm to you, we will notify you and the Office of the Privacy Commissioner of
          Canada.
        </p>
        <p>
          Service providers may store or process information outside Canada, as described
          in section 4. We keep your account information while your account is active. You
          can start account deletion in Account Settings, but it may be unavailable while
          co-parent access is active. When deletion completes, ParentsOS removes your
          account and related information it manages. Backup copies and information held
          by Google or other connected services are not deleted.
        </p>
      </>
    ),
  },
  {
    id: 'your-choices',
    title: 'Your choices',
    body: (
      <p>
        Disconnect a connected account in ParentsOS settings or in your Google account. To
        delete your account, use Account Settings; deletion may be unavailable while
        co-parent access is active. You can ask to access, correct, or delete personal
        information by contacting us below. We will respond within 30 days. If you are not
        satisfied with how we handle your information, contact the{' '}
        <a
          href="https://www.priv.gc.ca/en/report-a-concern/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Office of the Privacy Commissioner of Canada
        </a>
        .
      </p>
    ),
  },
  {
    id: 'emails',
    title: 'Emails from ParentsOS',
    body: (
      <p>
        ParentsOS sends service emails needed for account verification, password resets
        and household invitations. The current app does not send family-summary or
        marketing emails.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        We may update this policy. Review the current version on this page before using
        ParentsOS.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <p>
        ParentSOS Inc. — Privacy contact: Lynnette Visaya,{' '}
        <a href="mailto:contact@parentsos.ai">contact@parentsos.ai</a>
      </p>
    ),
  },
]

// Admin dashboard
import { Users, ClipboardList, CalendarDays, Activity } from 'lucide-react'
import { StatCard } from '../components/StatCard'

export default function Dashboard() {
  return (
    <section className="admin-dashboard">
      <div className="dashboard-welcome">
        <div>
          <p className="eyebrow">Monday, September 16</p>
          <h2>Good morning, Admin.</h2>
          <p>Here is a quick look at the ParentsOS workspace.</p>
        </div>
        <span className="demo-badge">Sample data</span>
      </div>
      <div className="stats-grid">
        <StatCard label="Registered families" value="128" detail="+12% from last month" />
        <StatCard
          label="Open tasks"
          value="342"
          detail="Across all family spaces"
          tone="gold"
        />
        <StatCard
          label="Upcoming events"
          value="76"
          detail="Next 7 days"
          tone="terracotta"
        />
        <StatCard
          label="Active this week"
          value="94%"
          detail="Sample engagement rate"
          tone="purple"
        />
      </div>
      <div className="admin-overview-grid">
        <article className="admin-panel">
          <div className="panel-heading">
            <h3>Recent activity</h3>
            <span>Sample data</span>
          </div>
          <div className="activity-row">
            <span className="activity-icon">
              <Users size={17} />
            </span>
            <div>
              <b>New family space created</b>
              <small>Two minutes ago</small>
            </div>
          </div>
          <div className="activity-row">
            <span className="activity-icon gold">
              <ClipboardList size={17} />
            </span>
            <div>
              <b>12 tasks completed</b>
              <small>Today</small>
            </div>
          </div>
          <div className="activity-row">
            <span className="activity-icon terracotta">
              <CalendarDays size={17} />
            </span>
            <div>
              <b>8 events added to calendars</b>
              <small>Today</small>
            </div>
          </div>
        </article>
        <article className="admin-panel">
          <div className="panel-heading">
            <h3>Platform status</h3>
            <Activity size={18} />
          </div>
          <div className="status-row">
            <span>Demo environment</span>
            <b className="status-live">Ready</b>
          </div>
          <div className="status-row">
            <span>Live data</span>
            <b className="status-planned">Not connected</b>
          </div>
        </article>
      </div>
    </section>
  )
}

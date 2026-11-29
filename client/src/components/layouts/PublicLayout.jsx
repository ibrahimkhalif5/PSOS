import { Outlet } from 'react-router-dom'
import { Footer } from '../common/Footer'
import { Navbar } from '../common/Navbar'

export default function PublicLayout() {
  return <><Navbar /><main><Outlet /></main><Footer /></>
}

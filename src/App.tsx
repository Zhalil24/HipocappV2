import Routers from './Routers/Routers'
import Header from './layout/layouts/UserHome/Header';
import Footer from "./layout/layouts/UserHome/Footer";
import { useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { AppDispatch } from './store/store';
import { readUser } from './core/services/authSession';
import { loadPermissions } from './core/services/permissions';
import { startConnection } from './store/slices/chatSlice';

function App() {
  const location = useLocation();
  const hideLayoutPaths = ['/login', '/sign-up', '/forgotpassword', '/admin'];
  const shouldHideLayout = hideLayoutPaths.includes(location.pathname);
  const dispatch = useDispatch<AppDispatch>();
  const userId = Number(readUser()?.id ?? 0);

  // Signed in: refresh permissions (roles may have changed) and keep one live connection for the whole app.
  useEffect(() => {
    if (!userId) return;
    loadPermissions();
    dispatch(startConnection(userId));
  }, [userId, dispatch]);
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#2b4560]">
      {!shouldHideLayout && <Header />}

      <main className="flex-grow">
        <Routers />
      </main>

      {!shouldHideLayout && <Footer />}
    </div>
  );
}

export default App

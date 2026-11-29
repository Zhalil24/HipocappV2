import AuthInput from "@/components/AuthInput";
import React, { useEffect, useState } from "react";
import { FaEnvelope, FaLock } from "react-icons/fa";
import { useFormik } from 'formik';
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/store/store";
import { clearMessage, fetchGoogleLogin, fetchLogin, resendVerification } from "@/store/slices/loginSlice";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import logo from '../../../layout/layouts/UserHome/Header/logo.png';
import { useNavigate } from "react-router";
import InfoPopup from "@/components/InfoPopup/InfoPopup";
import { Link } from "react-router-dom";

const Login = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const userLoginState = useSelector((state: RootState) => state.login);
  const serviceMessage = useSelector((state: RootState) => state.login.message);
  const [showPopup, setShowPopup] = useState(false);
  const [resendEmail, setResendEmail] = useState('');
  const needsVerification = userLoginState.code === 'email_not_confirmed';


  const formik = useFormik({
    initialValues: {
      userName: '',
      password: ''
    },
    onSubmit: (values) => {
      dispatch(fetchLogin(values))
    }
  });

  useEffect(() => {
    if (serviceMessage) {
      setShowPopup(true);
    }
  }, [serviceMessage]);

  useEffect(() => {
    if (userLoginState.data !== null) {
      navigate('/');
    }
  }, [userLoginState.data, navigate]);

  return (
    <div>
      {showPopup && serviceMessage && (
        <InfoPopup
          message={serviceMessage}
          type="info"
          onClose={() => { setShowPopup(false); if (!needsVerification) dispatch(clearMessage()); }}
        />
      )}

      <form onSubmit={formik.handleSubmit} className="space-y-5">
        <div className="min-h-screen flex items-center justify-center  px-4">
          <div className="bg-white border-2 border-[#FFB700] rounded-3xl shadow-2xl p-8 w-full max-w-md space-y-5">
            <div className="flex items-center justify-center gap-4 mb-6">
              <div className="w-40 h-40 rounded-full bg-[#2b4560] flex items-center justify-center">
                <img src={logo} alt="Logo" className="w-full h-full object-cover" />
              </div>
            </div>

            <div>
              <label className="block text-[#2B4560] font-semibold mb-1">
                Kullanıcı adı
              </label>
              <AuthInput
                type="text"
                placeholder="Kullanıcı adı"
                icon="user"
                value={formik.values.userName}
                onChange={formik.handleChange}
                name="userName"
              />
            </div>
            <div>
              <label className="block text-[#2B4560] font-semibold mb-1">
                Şifre
              </label>
              <AuthInput
                type="password"
                placeholder="********"
                icon="lock"
                value={formik.values.password}
                onChange={formik.handleChange}
                name="password"
              />

              <div className="mt-2 text-right">
                <Link
                  to="/forgotpassword"
                  className="text-sm text-[#2B4560] hover:underline"
                >
                  Şifremi unuttum
                </Link>
              </div>
            </div>
            {needsVerification && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 animate-in fade-in slide-in-from-top-2 duration-300">
                <p className="text-sm text-[#2B4560]">Doğrulama e-postası gelmediyse yeniden gönderebilirsiniz.</p>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={resendEmail}
                    onChange={e => setResendEmail(e.target.value)}
                    placeholder="E-posta adresiniz"
                    className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#FFB700]"
                  />
                  <button
                    type="button"
                    disabled={!resendEmail.includes('@')}
                    onClick={() => dispatch(resendVerification(resendEmail))}
                    className="rounded-lg bg-[#FFB700] px-3 py-1.5 text-sm font-semibold text-[#2B4560] disabled:opacity-50 transition"
                  >
                    Gönder
                  </button>
                </div>
              </div>
            )}
            <button
              type="submit"
              disabled={userLoginState.loading}
              className="w-full bg-[#2B4560] text-[#ffffff] font-bold py-2.5 rounded-lg hover:brightness-105 active:scale-[0.99] shadow-md transition-all disabled:opacity-70"
            >
              {userLoginState.loading ? 'Giriş yapılıyor…' : 'Giriş'}
            </button>
            <GoogleSignInButton onCredential={idToken => dispatch(fetchGoogleLogin(idToken))} />
            <div className="text-center text-sm text-gray-600 mt-2">
              Hesabınız yok mu?
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => navigate("/sign-up")}
                className="bg-[#2B4560] hover:bg-[#1f3550] text-white font-bold py-2.5 px-6 mt-2 rounded-full shadow-lg transform transition hover:scale-105 focus:outline-none focus:ring-4 focus:ring-[#2B4560]/50"
              >
                Hemen Kaydolun
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>


  );
};

export default Login;

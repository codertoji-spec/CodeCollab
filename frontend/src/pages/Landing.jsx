import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useCompactLayout from '../hooks/useCompactLayout'
import ParticleText from '../components/ParticleText'
import WarpText from '../components/WarpText'
import GradientWaves from '../components/GradientWaves'
import SpecularButton from '../components/SpecularButton'
import { useAuth } from '../context/AuthContext'
import { formatUsername } from '../utils/format'
import usePageMeta from '../hooks/usePageMeta'

const hslToHex = (h, s, l) => {
  l /= 100;
  const a = (s * Math.min(l, 1 - l)) / 100;
  const f = n => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

export default function Landing() {
  const compact = useCompactLayout();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [hue, setHue] = useState(0);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  usePageMeta();

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.profile-dropdown-container')) {
        setProfileDropdownOpen(false)
      }
    }
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  useEffect(() => {
    if (compact) return;
    let animationFrameId;
    const animate = () => {
      setHue(h => (h + 0.165) % 360); // Slowly loop RGB hues
      animationFrameId = requestAnimationFrame(animate);
    };
    animate();
    return () => cancelAnimationFrame(animationFrameId);
  }, [compact]);

  return (
    <div className="min-h-[100svh] flex flex-col relative overflow-hidden bg-dark-900">
      
      {/* Background Layer */}
      <div className="absolute inset-0 z-0">
        <GradientWaves
          horizonColor={hslToHex((hue + 40) % 360, 100, 50)}
          waveColor={hslToHex(hue, 100, 65)}
          crestColor="#FFFFFF"
          speed={0.4}
          amplitude={2.5}
          waveScale={0.6}
          waveRatio={0.9}
          swell={35}
          turbulence={20}
          tilt={1.11}
          zoom={1.0}
          height={5.5}
          fogDepth={15}
          detail={compact ? 'low' : 'medium'}
          brightness={1.0}
          opacity={1.0}
          mouseInteraction={true}
          parallaxStrength={0.5}
          grain={true}
          grainIntensity={0.05}
        />
      </div>

      {/* Content Layer */}
      <div className="relative z-10 flex flex-col min-h-[100svh] pointer-events-none">
        {/* Navbar */}
        <nav className="flex items-center justify-end px-4 py-2 md:px-8 md:py-5 pointer-events-auto">
          <div className="flex items-center gap-3">
            {user ? (
              <>
                <div className="flex items-center relative profile-dropdown-container">
                  <button 
                    type="button"
                    aria-label="User profile menu"
                    className="flex items-center justify-center bg-white/5 w-10 h-10 rounded-full border border-white/10 shadow-lg relative z-20 cursor-pointer hover:border-purple-500/50 transition-colors focus:outline-none"
                    onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  >
                    {user?.avatar_url ? (
                      <img src={user.avatar_url} alt={`${user.username || 'User'} profile avatar`} className="w-8 h-8 rounded-full object-cover pointer-events-none" />
                    ) : (
                      <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-inner pointer-events-none">
                        {formatUsername(user?.username)?.[0]?.toUpperCase()}
                      </div>
                    )}
                  </button>
                  
                  {profileDropdownOpen && (
                    <div className="absolute top-full right-0 mt-2 w-48 bg-[#1A1625] border border-white/10 rounded-xl shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95 duration-100">
                      <div className="px-4 py-3 border-b border-white/5 mb-1">
                        <p className="text-sm text-white font-medium truncate">{user?.username}</p>
                        <p className="text-xs text-slate-400 truncate">{user?.email}</p>
                      </div>
                      <button 
                        onClick={(e) => { e.stopPropagation(); logout(); }}
                        className="w-full text-left px-4 py-2 text-sm text-red-400 hover:text-red-300 hover:bg-red-400/10 transition-colors flex items-center gap-2"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                        </svg>
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Link aria-label="Sign in to CodeCollab" to="/login" className="relative block" style={{ width: '120px', height: '50px' }}>
                {compact ? <span className="flex h-full items-center justify-end text-base font-bold">Sign In</span> : <WarpText
                  text="Sign In"
                  color="#ffffff"
                  warpStrength={0.08}
                  warpScale={1.7}
                  speed={0.55}
                  pointerInfluence={0.42}
                  pointerStrength={0.38}
                  refraction={0.018}
                  ripple={true}
                  fontSize="1.1rem"
                  fontWeight={700}
                  style={{ width: '100%', height: '100%', minHeight: 'auto' }}
                />}
              </Link>
            )}
          </div>
        </nav>

        {/* Hero */}
        <div data-main-content tabIndex={-1} role="main" className="flex-1 flex flex-col items-center justify-center text-center px-4 py-4 md:px-6 md:py-10 fade-in-up">
          <div className="mb-2 md:mb-4 drop-shadow-2xl pointer-events-auto w-full max-w-[800px] h-24 md:h-40 flex items-center justify-center">
            {compact ? <span aria-hidden="true" className="text-[min(12vw,5rem)] font-extrabold tracking-tight text-white">CodeCollab</span> : <ParticleText
              text="CODECOLLAB"
              particleSize={4}
              density={4}
              color={hslToHex((hue + 180) % 360, 100, 85)}
              highlightColor={hslToHex((hue + 220) % 360, 100, 60)}
              scatter={180}
              gatherDuration={2000}
              stagger={180}
              pointerRepel={48}
              repelRadius={220}
              idleDrift={0.3}
              trigger="hover"
              fontSize="clamp(3rem, 12vw, 8rem)"
              fontWeight={900}
              fontFamily="inherit"
              glow={true}
            />}
          </div>

          <h1 className="text-xl md:text-3xl font-bold text-white drop-shadow-lg">
            Real-time collaborative code editor
          </h1>
          <p className="mt-3 mb-6 max-w-lg text-base md:text-lg text-white drop-shadow-lg [text-wrap:balance]">
            Share a room, follow live cursors and chat as you code.
            Run code together in 37 languages, including Python, JavaScript and C++.
          </p>

          <div className="flex items-center gap-4 flex-wrap justify-center relative z-20 pointer-events-auto">
            <SpecularButton
              size="lg"
              radius={18}
              tint="#ffffff"
              tintOpacity={0}
              blur={0}
              textColor="#f5f5f5"
              lineColor="#ffffff"
              baseColor="#525252"
              intensity={1}
              shineSize={10}
              shineFade={40}
              thickness={1}
              speed={0.35}
              followMouse={true}
              proximity={250}
              autoAnimate={false}
              onClick={() => navigate(user ? '/dashboard' : '/login')}
            >
              {user ? 'Open Dashboard →' : 'Start Coding Free →'}
            </SpecularButton>
          </div>
          <nav aria-label="Resources" className="mt-4 flex gap-6 text-sm text-white pointer-events-auto">
            <Link className="py-3 underline underline-offset-4" to="/help">How to use CodeCollab</Link>
            <Link className="py-3 underline underline-offset-4" to="/privacy">Privacy policy</Link>
          </nav>
        </div>
      </div>
    </div>
  )
}

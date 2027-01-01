import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Pulse from "./pages/Pulse";
import PlaylistManager from "./pages/PlaylistManager";
import Shelf from "./pages/Shelf";
import Settings from "./pages/Settings";

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route element={<Layout />}>
              <Route path="/pulse" element={<Pulse />} />
              <Route path="/playlist-manager" element={<PlaylistManager />} />
              <Route path="/shelf" element={<Shelf />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
            {/* Anything else, old bookmarks included, starts over at the front page. */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;

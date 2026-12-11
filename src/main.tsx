import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ThemeStyleProvider } from './context/ThemeStyleContext.tsx';
import { VisualDensityProvider } from './context/VisualDensityContext.tsx';
import { ColorModeProvider } from './context/ColorModeContext.tsx';
import { SectionErrorBoundary } from './components/SectionErrorBoundary.tsx';

createRoot(document.getElementById('root')!).render(
  <ThemeStyleProvider>
    <ColorModeProvider>
      <VisualDensityProvider>
        <SectionErrorBoundary variant="root" sectionLabel="RadarNBA">
          <App />
        </SectionErrorBoundary>
      </VisualDensityProvider>
    </ColorModeProvider>
  </ThemeStyleProvider>
);


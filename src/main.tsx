import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ThemeStyleProvider } from './context/ThemeStyleContext.tsx';
import { VisualDensityProvider } from './context/VisualDensityContext.tsx';
import { ColorModeProvider } from './context/ColorModeContext.tsx';
import { SpecialEventProvider } from './context/SpecialEventContext.tsx';
import { SectionErrorBoundary } from './components/SectionErrorBoundary.tsx';
import { initPwaServiceWorker } from './utils/pwaOfflineSupport.ts';

initPwaServiceWorker();

createRoot(document.getElementById('root')!).render(
  <ThemeStyleProvider>
    <ColorModeProvider>
      <VisualDensityProvider>
        <SpecialEventProvider>
          <SectionErrorBoundary variant="root" sectionLabel="RadarNBA">
            <App />
          </SectionErrorBoundary>
        </SpecialEventProvider>
      </VisualDensityProvider>
    </ColorModeProvider>
  </ThemeStyleProvider>
);


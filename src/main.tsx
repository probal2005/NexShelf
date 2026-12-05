import { LocaleProvider } from './utils/locale';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<LocaleProvider><App /></LocaleProvider>);

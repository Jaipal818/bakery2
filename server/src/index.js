import { app } from './app.js';
import { config } from './config.js';
import { sweep } from './services/orders.js';

app.listen(config.port, () => console.log(`SHIVAM BAKERY running on ${config.appUrl} (port ${config.port})`));
setInterval(() => sweep().catch((e) => console.error('sweep', e.message)), 30000);

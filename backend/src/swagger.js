import fs from 'fs';
import yaml from 'js-yaml';
import path from 'path';
import { fileURLToPath } from 'url';

// Ricostruzione di __dirname per i moduli ES (import/export)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Leggi il file swagger.yaml e parsalo in un oggetto JavaScript
const yamlPath = path.join(__dirname, '../swagger.yaml');
const fileContents = fs.readFileSync(yamlPath, 'utf8');
const swaggerDocument = yaml.load(fileContents);

export default swaggerDocument;
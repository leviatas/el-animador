import { upsertAdminPasswordUser } from "../auth/users.js";

// Crea (o resetea) una cuenta admin con usuario y contraseña, por si el login
// con Google todavía no está configurado:
//   npm run seed -- <usuario> <contraseña>
const [username, password] = process.argv.slice(2);
if (!username || !password) {
  console.error("Uso: npm run seed -- <usuario> <contraseña>");
  process.exit(1);
}
const user = upsertAdminPasswordUser(username, password);
console.log(`Listo: admin "${user.username}" (id ${user.id}) activo.`);

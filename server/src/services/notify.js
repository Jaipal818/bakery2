import { query, one } from '../db.js';
import { sendEmail, sendWhatsApp } from './integrations.js';

/** In-app notification, plus email and (if opted in) WhatsApp. Never blocks or fails the request. */
export async function notify(userId, title, body) {
  try {
    await query('insert into notifications(user_id,title,body) values ($1,$2,$3)', [userId, title, body]);
    const u = await one('select email,phone,whatsapp_opt_in from users where id=$1', [userId]);
    Promise.allSettled([sendEmail(u.email, `SHIVAM BAKERY: ${title}`, body), u.whatsapp_opt_in && sendWhatsApp(u.phone, title, body)])
      .then((r) => r.forEach((x) => x.status === 'rejected' && console.error('notify', x.reason.message)));
  } catch (e) {
    console.error('notify', e.message);
  }
}

export async function notifyStaff(title, body) {
  for (const u of await query("select id from users where role in ('owner','admin') and active")) await notify(u.id, title, body);
}

export const log = (userId, action) => query('insert into activity_logs(user_id,action) values ($1,$2)', [userId, action]);

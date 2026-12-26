"""Writes seed.sql and the sample product illustrations (replace them with real photos from the dashboard)."""
import pathlib
root = pathlib.Path(__file__).parent.parent
art = root / 'client/src/public/products'; art.mkdir(parents=True, exist_ok=True)

def circles(pts, r, fill): return ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"/>' for x, y in pts)
plate = '<ellipse cx="200" cy="215" rx="150" ry="48" fill="#fff" opacity=".95"/>'
SHAPES = {
 'idly': plate + ''.join(f'<ellipse cx="{x}" cy="{y}" rx="48" ry="27" fill="#fffaf0" stroke="#e7d3ac" stroke-width="3"/>' for x,y in [(150,190),(250,190),(200,218)]),
 'dosa': plate + '<path d="M70 215 L300 105 Q345 130 315 165 Z" fill="#d98a2b"/><path d="M110 205 L300 120" stroke="#f3b95f" stroke-width="10"/>',
 'poori': plate + circles([(150,185),(250,185)],48,'#e3a142') + circles([(200,200)],52,'#efb457'),
 'vada': plate + ''.join(f'<circle cx="{x}" cy="190" r="30" fill="none" stroke="#b8691f" stroke-width="30"/>' for x in (140,262)),
 'drink': '<path d="M140 110h120l-14 130h-92z" fill="#fff"/><path d="M148 140h104l-10 92h-84z" fill="#9a5a2a"/><path d="M258 135q55 10 -6 62" fill="none" stroke="#fff" stroke-width="14"/><path d="M175 90q-18-22 0-42M215 90q-18-22 0-42" fill="none" stroke="#fff" stroke-width="6"/>',
 'cold': '<path d="M145 90h110l-18 155h-74z" fill="#fff" opacity=".9"/><path d="M152 130h96l-13 107h-70z" fill="#e2572b"/><path d="M215 130l35-80" stroke="#5b2c12" stroke-width="10"/>',
 'pizza': '<circle cx="200" cy="155" r="112" fill="#d99036"/><circle cx="200" cy="155" r="94" fill="#f6c453"/>' + circles([(165,120),(240,130),(205,180),(150,185),(250,190),(200,100)],17,'#bf3b24') + circles([(195,140),(175,160),(232,165)],7,'#4c7a34'),
 'burger': '<path d="M90 140a110 70 0 0 1 220 0z" fill="#d98a2b"/><rect x="86" y="145" width="228" height="20" rx="10" fill="#5b9a3c"/><rect x="92" y="165" width="216" height="32" rx="16" fill="#6b351b"/><rect x="92" y="200" width="216" height="36" rx="18" fill="#e3a142"/>' + circles([(160,100),(200,88),(240,104)],4,'#fff3d6'),
 'sandwich': plate + '<path d="M90 210L200 80l110 130z" fill="#f3cf8b" stroke="#b8691f" stroke-width="12"/><path d="M125 185h150" stroke="#5b9a3c" stroke-width="14"/><path d="M140 162h120" stroke="#bf3b24" stroke-width="10"/>',
 'bowl': '<path d="M80 150h240q-10 95-120 95T80 150z" fill="#7a3f1d"/><ellipse cx="200" cy="150" rx="120" ry="36" fill="#f6c453"/>' + circles([(150,148),(200,135),(250,152),(215,163),(175,165)],8,'#4c7a34') + circles([(175,140),(232,142)],8,'#e2572b'),
 'puff': plate + '<path d="M95 205q20-105 105-105t105 105z" fill="#e3a142"/><path d="M135 165q65-35 130 0M120 190q80-30 160 0" fill="none" stroke="#a95f1c" stroke-width="8"/>',
 'cake': plate + '<rect x="105" y="125" width="190" height="95" rx="14" fill="#7a3f1d"/><path d="M105 140q0-20 20-20h150q20 0 20 20v18q-19 22-38 0-19 22-38 0-19 22-38 0-19 22-38 0-19 22-38 0z" fill="#fff1d6"/><path d="M200 70v45" stroke="#e2572b" stroke-width="10"/><circle cx="200" cy="62" r="10" fill="#f6c453"/>',
 'pastry': plate + '<path d="M110 215V150l180-55v120z" fill="#f4c98a"/><path d="M110 150l180-55v28l-180 55z" fill="#e2778a"/><circle cx="255" cy="90" r="17" fill="#bf3b24"/>',
 'biscuit': plate + circles([(150,175),(250,175),(200,145)],48,'#c9822f') + circles([(140,165),(165,190),(200,130),(215,155),(245,165),(262,190)],7,'#5b2c12'),
 'samosa': plate + '<path d="M85 215L160 100l75 115z" fill="#d98a2b"/><path d="M180 222L250 120l70 102z" fill="#e8a33c"/>',
 'bajji': plate + ''.join(f'<ellipse cx="{x}" cy="180" rx="28" ry="62" fill="#e3a142" transform="rotate({a} {x} 180)"/><path d="M{x} 118v-24" stroke="#4c7a34" stroke-width="10" transform="rotate({a} {x} 180)"/>' for x,a in [(140,-22),(200,0),(260,22)]),
 'roll': plate + '<rect x="90" y="140" width="220" height="70" rx="35" fill="#f3cf8b" transform="rotate(-12 200 175)"/>' + circles([(100,192),(112,185),(108,205)],10,'#bf3b24'),
 'combo': plate + circles([(145,180)],52,'#e3a142') + '<rect x="220" y="115" width="75" height="100" rx="12" fill="#fff" stroke="#7a3f1d" stroke-width="10"/><circle cx="190" cy="205" r="28" fill="#fffaf0" stroke="#e7d3ac" stroke-width="4"/>',
}
BG = ['#f8e3bd', '#f5d3a6', '#fbe9c8', '#f2c98f']
for i, (name, body) in enumerate(SHAPES.items()):
    (art / f'{name}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="{BG[i%4]}"/>{body}</svg>')

def q(s): return "'" + str(s).replace("'", "''") + "'"
CATS = [('Breakfast','morning','06:00','11:59'),('Tea & Coffee','morning','06:00','11:59'),('Breakfast Combos','morning','06:00','11:59'),
 ('Pizza & Burgers','afternoon','12:00','16:59'),('Rice & Noodles','afternoon','12:00','16:59'),('Puffs & Sandwiches','afternoon','12:00','16:59'),
 ('Cakes & Pastries','evening','17:00','22:00'),('Snacks','evening','17:00','22:00'),('Biscuits & Drinks','evening','17:00','22:00'),('Evening Combos','evening','17:00','22:00')]
# category, name, art, price ₹, discount ₹, stock, description, special, combo, bogo
P = [
 (1,'Idly (4 pcs)','idly',40,None,60,'Soft steamed idlis with sambar and two chutneys.',1,0,0),
 (1,'Masala Dosa','dosa',70,60,50,'Crisp dosa filled with potato masala.',1,0,0),
 (1,'Poori Curry (3 pcs)','poori',55,None,40,'Puffed pooris with potato curry.',0,0,0),
 (1,'Medu Vada (2 pcs)','vada',35,None,45,'Crunchy lentil vadas with chutney.',0,0,0),
 (2,'Masala Tea','drink',15,None,150,'Strong tea with cardamom and ginger.',0,0,0),
 (2,'Filter Coffee','drink',25,None,120,'South Indian filter coffee.',0,0,0),
 (3,'Tiffin Combo','combo',110,89,30,'2 idly, 1 vada, mini dosa and filter coffee.',0,1,0),
 (4,'Margherita Pizza','pizza',159,139,25,'Tomato, mozzarella and basil.',0,0,0),
 (4,'Paneer Tikka Pizza','pizza',229,None,20,'Paneer tikka, onion and capsicum.',0,0,0),
 (4,'Veg Burger','burger',79,None,35,'Crisp vegetable patty with house sauce.',0,0,0),
 (4,'Chicken Burger','burger',119,99,30,'Juicy chicken patty, lettuce and mayo.',0,0,0),
 (5,'Veg Fried Rice','bowl',110,None,30,'Wok-tossed rice with vegetables.',0,0,0),
 (5,'Chicken Noodles','bowl',140,None,25,'Hakka noodles with chicken.',0,0,0),
 (6,'Veg Puff','puff',20,None,80,'Flaky puff with spiced vegetables.',0,0,0),
 (6,'Egg Puff','puff',25,None,70,'Flaky puff with masala egg.',0,0,1),
 (6,'Grilled Cheese Sandwich','sandwich',90,None,30,'Buttery grilled sandwich with cheese.',0,0,0),
 (7,'Black Forest Cake (500 g)','cake',399,349,12,'Chocolate sponge, cream and cherries.',1,0,0),
 (7,'Butterscotch Cake (500 g)','cake',379,None,10,'Butterscotch cream with praline.',0,0,0),
 (7,'Chocolate Truffle Pastry','pastry',85,75,24,'Dark chocolate ganache slice.',0,0,0),
 (7,'Pineapple Pastry','pastry',60,None,24,'Light cream pastry with pineapple.',0,0,0),
 (8,'Samosa (2 pcs)','samosa',30,None,90,'Crisp samosas with potato filling.',1,0,0),
 (8,'Mirchi Bajji (4 pcs)','bajji',35,None,50,'Stuffed chillies fried in gram batter.',0,0,0),
 (8,'Paneer Roll','roll',90,None,30,'Paneer and onions in a soft wrap.',0,0,0),
 (9,'Osmania Biscuits (250 g)','biscuit',120,None,40,'Buttery, lightly salted tea biscuits.',0,0,0),
 (9,'Fruit Biscuits (250 g)','biscuit',140,125,30,'Cookies with candied fruit.',0,0,0),
 (9,'Cool Drink (300 ml)','cold',25,None,100,'Chilled soft drink.',0,0,0),
 (10,'Chai Snack Combo','combo',80,65,40,'2 samosa, 1 veg puff and masala tea.',0,1,0),
]
out = ['-- Generated by generate-seed.py. Sample data: edit prices and stock from the owner dashboard.']
for i,(n,s,a,b) in enumerate(CATS): out.append(f"insert into categories(name,slot,slot_start,slot_end,sort) values ({q(n)},{q(s)},{q(a)},{q(b)},{i});")
for c,n,a,p,d,st,desc,sp,co,bg in P:
    out.append(f"insert into products(category_id,name,description,image_url,price_paise,discount_price_paise,stock,is_special,is_combo,bogo) values ({c},{q(n)},{q(desc)},'/products/{a}.svg',{p*100},{d*100 if d else 'null'},{st},{bool(sp)},{bool(co)},{bool(bg)});")
out.append("insert into inventory(product_id,change,reason) select id,stock,'opening stock' from products;")
for code,desc,kind,val,mn,mx,first,bday,limit in [
 ('WELCOME50','50% off your first order (up to ₹100)','percent',50,19900,10000,True,False,1),
 ('SWEET40','₹40 off orders above ₹299','flat',4000,29900,None,False,False,100),
 ('FREEDEL','Free delivery above ₹199','free_delivery',0,19900,None,False,False,100),
 ('BIRTHDAY','20% off on your birthday (up to ₹200)','percent',20,0,20000,False,True,1)]:
    out.append(f"insert into coupons(code,description,kind,value,min_order_paise,max_discount_paise,first_order_only,birthday_only,per_user_limit) values ('{code}',{q(desc)},'{kind}',{val},{mn},{mx or 'null'},{first},{bday},{limit});")
import json
settings = {
 'shop': {'name':'SHIVAM BAKERY','phone':'+91 90000 00000','whatsapp':'919000000000','email':'hello@example.com',
          'address':'Edit this address in Settings','lat':17.385,'lng':78.4867,'opens':'06:00','closes':'22:00','upi_id':''},
 'delivery': {'base_paise':3000,'base_km':3,'per_km_paise':800,'free_above_paise':49900,'max_km':12},
 'loyalty': {'rupees_per_point':20,'max_redeem_percent':20,'referral_points':50},
 'menu': {'enforce_times':False},
 'cake': {'flavours':{'Vanilla':600,'Chocolate':700,'Butterscotch':700,'Black Forest':750,'Red Velvet':900,'Fresh Fruit':850},
          'designs':{'Classic cream':0,'Floral':250,'Photo print':350,'Cartoon theme':500,'Two tier':900},
          'weights':[0.5,1,1.5,2,3,5],'eggless_per_kg':80,'notice_hours':24},
}
for k,v in settings.items(): out.append(f"insert into settings values ('{k}',{q(json.dumps(v))});")
(root / 'database/seed.sql').write_text('\n'.join(out) + '\n')

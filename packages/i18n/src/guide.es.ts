import type { guideEn } from './guide.en.ts';

/** The guide in Spanish. How it works is explained in guide.en.ts. */
export const guideEs: Record<keyof typeof guideEn, string> = {
  'guide.title': 'Cómo usar Mullu',
  'guide.goTo': 'Ir a {0}',
  'guide.group.daily': 'Día a día',
  'guide.group.accounts': 'Cuentas',
  'guide.group.repeat': 'Lo que se repite',
  'guide.group.others': 'Dinero de otros',
  'guide.group.plan': 'Presupuestos y categorías',

  'guide.add.q': '¿Cómo registro un gasto?',
  'guide.add.a': `1. Abre <nav.add> y escribe el monto.
2. Toca una categoría. La subcategoría es opcional.
3. Toca <save>.
La cuenta y la fecha de hoy ya están elegidas. Tócalas para cambiarlas.`,
  'guide.change.q': '¿Cómo cambio o elimino un registro?',
  'guide.change.a': `Tócalo en Inicio, o toca la lupa que está ahí para encontrar uno anterior por su nombre, categoría, cuenta, monto o mes.
Cambia lo que necesites, o elimínalo. Lo eliminado va a <home.trash>, en <records.title>, y desde ahí lo puedes restaurar.`,
  'guide.card.q': '¿Cómo pago mi tarjeta de crédito?',
  'guide.card.a': `Registra cada compra el día que la haces, con la tarjeta como cuenta. Ahí es cuando cuenta como gasto.
Cuando pagues la tarjeta:
1. Abre <nav.add> y elige <transfer>.
2. Elige tu banco en <add.from> y la tarjeta en <add.to>.
Una transferencia nunca es un gasto, así que nada se cuenta dos veces. Los préstamos funcionan igual.`,
  'guide.cash.q': '¿Sacar efectivo es un gasto?',
  'guide.cash.a': `Lo más fácil: sí. Regístralo como gasto en la categoría <starter.cash>, y olvídate de lo pequeño que compras con ese dinero.
Si quieres seguir cada moneda, crea una cuenta de tipo <kind.cash>. Entonces un retiro es una <transfer> hacia ella, y cada compra es un gasto pagado desde ella.`,
  'guide.offline.q': '¿Qué pasa si no tengo conexión?',
  'guide.offline.a': `La app se abre con lo último que mostró, y los registros nuevos se guardan en este dispositivo. Inicio los muestra en <unsent.title>, y tus totales los incluyen cuando se envían.
Solo se envían con la app abierta, así que ábrela de nuevo cuando tengas señal. No borres la app mientras algo esté pendiente.
Para cambiar registros y pagos recurrentes se necesita conexión.`,
  'guide.data.q': '¿Cómo guardo una copia de mis datos?',
  'guide.data.a': `En <nav.settings>, toca <settings.export>. Recibes un archivo con tus registros y cuentas que puedes abrir en Excel.`,

  'guide.balance.q': 'Mi saldo no coincide con el banco. ¿Qué hago?',
  'guide.balance.a': `Primero revisa si falta un registro o si alguno tiene otro monto. Si no lo encuentras:
1. Abre la cuenta y toca <accounts.correct>.
2. Escribe lo que dice el banco.
3. Elige <accounts.withRecord> para ver la diferencia en tus registros, o <accounts.noRecord> si viene de antes de empezar.
Una corrección nunca cuenta como gasto ni como ingreso.`,
  'guide.total.q': '¿Por qué hay dinero que no está en el total?',
  'guide.total.a': `Las inversiones empiezan fuera del total, porque no gastas desde ellas. Se muestran aparte, debajo del total.
Para cambiarlo, abre la cuenta, toca <edit> y marca o desmarca <accounts.inTotal>.`,
  'guide.invest.q': '¿Cómo sigo una inversión?',
  'guide.invest.a': `Cuando pongas o saques dinero, registra una <transfer>.
Cuando cambie su valor, abre la cuenta, toca <accounts.correct> y escribe cuánto vale ahora. Mullu muestra cuánto ganaste o perdiste.`,
  'guide.goals.q': '¿Cómo funcionan las metas de ahorro?',
  'guide.goals.a': `En <nav.accounts>, abre <goals.title>. Di para qué ahorras, cuánto necesitas y, si quieres, para cuándo.
No registras nada para una meta. Pasa dinero a tu cuenta de ahorros con una <transfer>, y la meta se llena sola.
Con varias metas en una cuenta, se llena la primera y luego la siguiente. Para cambiar cuál va primero, abre una meta y toca <goals.first>.
Cuando uses el dinero, registra el gasto y toca <goals.remove>.`,
  'guide.cardDates.q': '¿Cómo sé cuánto pagar de mi tarjeta, y cuándo?',
  'guide.cardDates.a': `Abre la tarjeta y toca <card.add>. Escribe su cupo, el día de corte y el último día de pago, como en tu estado de cuenta.
Inicio muestra cuánto pagar y hasta cuándo. Es lo que debías el día de corte, menos lo que pagaste desde entonces. Lo que compras después es para el próximo corte.
Para pagarla, abre la tarjeta y toca <card.record>.
Si compraste algo diferido, regístralo así y solo se piden las cuotas que ya llegaron. Mira <guide.installments.q>`,
  'guide.installments.q': '¿Cómo registro algo que pago en cuotas?',
  'guide.installments.a': `1. Abre <nav.add>, escribe el precio completo, elige la tarjeta y la categoría.
2. Toca <installment.action> y elige el número de meses. Si el banco cobra intereses, escribe lo que cobra cada mes.
3. Revisa el primer mes y guarda. Si ya registraste la compra, ábrela y haz lo mismo.
Así cada mes cuenta solo su parte como gasto, y una compra grande no se come un presupuesto. Los intereses van a su propia categoría. La tarjeta sigue mostrando todo lo que debes, y el cupo baja por el precio completo.
Si el banco junta varias compras, abre la tarjeta y toca <installment.groupAction>.
Para ver cuánto falta, cambiarlo o quitarlo, abre la tarjeta y toca la compra. Para cambiar su precio, primero quita las cuotas.`,
  'guide.hide.q': '¿Oculto o elimino una cuenta?',
  'guide.hide.a': `Abre la cuenta y toca <edit> para ver las dos opciones.
<hide> es para una cuenta que todavía tienes y no usas. Su dinero sigue contando en tu total.
<delete> es para una que ya no tienes. Su dinero deja de contar, y la puedes restaurar desde <home.trash>.
En los dos casos se quedan sus registros, así que tus gastos pasados no cambian.`,

  'guide.recurring.q': '¿Cómo agrego un pago que se repite?',
  'guide.recurring.a': `Mientras lo registras en <nav.add>, toca <repeat.ask> y elige cada cuánto. Si ya lo registraste, ábrelo y haz lo mismo.
Elige <repeat.auto> si el monto es siempre igual, o <repeat.askMe> si cambia, como la luz.
También sirve para tu sueldo y para transferencias.`,
  'guide.oneMonth.q': '¿Cómo cambio o salto solo un mes?',
  'guide.oneMonth.a': `1. Abre el pago recurrente y toca el mes.
2. Cambia el monto, la fecha o la cuenta, y toca <payment.change>.
3. Elige <scope.one>. Usa <scope.future> cuando el cambio sea definitivo.
Si ese mes no pagas, toca <payment.skip>. Lo puedes restaurar después.`,
  'guide.untilPaid.q': '¿Cuánto puedo gastar hasta que me paguen?',
  'guide.untilPaid.a': `Inicio lo dice en <until.title>. Tócalo para ver de dónde sale el número.
Es el dinero de tus cuentas del día a día, menos lo que debes en tus tarjetas y los pagos recurrentes que vienen antes de tu próximo sueldo. Los ahorros, las inversiones y los préstamos quedan fuera.
Agrega tu sueldo y tus cuentas por pagar como pagos recurrentes para que sea correcto. La comida y lo demás que compras no se resta hasta que lo registras.`,
  'guide.tax.q': '¿Cómo agrego un impuesto o una comisión?',
  'guide.tax.a': `Después de escribir el monto de un gasto, toca <charge.add>. Elige el impuesto, o escribe el costo.
Se suma a lo que salió de tu cuenta, y cuenta en su propia categoría, que puedes cambiar, por ejemplo a un seguro. Un pago recurrente lo recuerda.
Un ingreso o una transferencia tienen <add.fee> en su lugar.`,
  'guide.incomeFee.q': 'El banco cobra una comisión por mi sueldo. ¿Cómo lo registro?',
  'guide.incomeFee.a': `1. Abre <nav.add>, elige <income> y escribe el monto completo, antes de la comisión.
2. Toca <add.fee> y escribe lo que cobró el banco.
Tu cuenta recibe el resto, igual que en el banco. El monto completo cuenta como ingreso, y la comisión como gasto en su propia categoría. Si se repite, recuerda los dos.`,

  'guide.split.q': '¿Cómo divido un gasto con otros?',
  'guide.split.a': `1. Abre <nav.add>, escribe todo lo que pagaste y elige la categoría.
2. Toca <split.action> y elige quién te debe una parte. Las partes son iguales, y puedes escribir otros montos.
3. Guárdalo. Si ya registraste el gasto, ábrelo y haz lo mismo.
Inicio muestra quién te debe en <owed.title>. Tócalo y, cuando alguien pague, toca <payers.paid>. Si pagó otro monto, toca antes su nombre.
Todo el gasto cuenta como tuyo hasta que paguen. Entonces baja, en el mes en que llega el dinero. Si nunca paga, toca su nombre y luego <owed.wont>.`,
  'guide.paidBack.q': 'Alguien me pagó su parte. ¿Cómo lo registro?',
  'guide.paidBack.a': `Si es por un gasto, abre ese gasto y toca <back.action>.
Si es por varias cosas, como suscripciones que compartes:
1. Abre <nav.add>, elige <income> y luego <starter.paidBack>.
2. En <back.which>, elige <back.category>.
Baja lo que gastaste, y no cuenta como ingreso.`,
  'guide.monthly.q': '¿Cómo sé quién no me ha pagado este mes?',
  'guide.monthly.a': `En <nav.settings>, abre <payers.title> y agrega a cada persona y cuánto paga.
Inicio muestra quién no ha pagado todavía. Cuando pague, toca <payers.paid>. Para cambiar antes el monto, la fecha o el mes, toca su nombre.
Nada se registra hasta que lo confirmas.`,

  'guide.budget.q': '¿Cómo funcionan los presupuestos?',
  'guide.budget.a': `En Inicio, toca <spending.open>, luego <spending.budgets>, y escribe cuánto quieres gastar cada mes en cada categoría. Deja vacío lo que no quieras limitar.
Se ponen una sola vez. Un cambio empieza este mes, y los meses pasados se quedan como estaban.
Lo que sobra no pasa al mes siguiente.`,
  'guide.aside.q': '¿Cómo me aseguro de ahorrar cada mes?',
  'guide.aside.a': `1. En Inicio, toca <spending.open>, luego <spending.budgets>, y luego <budget.set> o <budget.edit>.
2. En <aside.title>, escribe cuánto pasar cada mes a cada cuenta de ahorros o de inversión, o cuánto pagar de un préstamo. Si una meta tiene fecha, con un toque se llena lo que necesita.
Inicio dice <aside.missing> hasta que lo pases. Tócalo, luego toca la cuenta, y la transferencia ya está llena. Para no olvidarlo, haz que esa transferencia se repita el día después de tu sueldo.
No es un gasto, porque el dinero sigue siendo tuyo. <plan.title> lo resta de tus ingresos junto con tus presupuestos, y muestra cuánto queda.
Cuando termina el mes, <saved.title> muestra lo que recibiste y no gastaste, y cuánto de eso pasaste.`,
  'guide.average.q': '¿Cuánto presupuesto pongo en cada categoría?',
  'guide.average.a': `En Inicio, toca <spending.open>, luego <spending.average>. Ves cuánto costó cada categoría en un mes normal de ese año. Las flechas cambian el año.
Solo cuentan los meses completos, así que el mes actual queda fuera. Cada categoría se divide para todos esos meses, también los que no tienen gastos. Así, algo que pagas una vez al año muestra cuánto apartar cada mes.
Para usar los promedios, toca <budget.set> o <budget.edit>. Cada categoría muestra su promedio y con un toque se llena. Puedes cambiarlo antes de guardar.`,
  'guide.categories.q': '¿Cómo cambio mis categorías?',
  'guide.categories.a': `En <nav.settings>, abre <settings.spending> o <settings.income>. Puedes agregarlas, cambiarles el nombre, moverlas u ocultarlas.
También puedes crear una mientras registras un gasto: toca <new> al final de las categorías.
Ocultar una categoría conserva sus registros.`,
};

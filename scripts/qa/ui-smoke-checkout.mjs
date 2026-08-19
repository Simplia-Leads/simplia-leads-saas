import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:8080";
const OUT = process.env.OUT_DIR ?? ".";
const results = [];
const check = (name, ok, extra = "") => {
    results.push({ name, ok, extra });
    console.log(`${ok ? "ok  " : "FAIL"} - ${name}${extra ? ` (${extra})` : ""}`);
};

const stepOpen = async (page, step) => {
    const card = page.locator(`#checkout-step-${step}`);
    return (await card.locator("button[aria-expanded]").first().getAttribute("aria-expanded")) === "true";
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
page.on("pageerror", (error) => consoleErrors.push(String(error)));

await page.goto(`${BASE}/checkout`, { waitUntil: "networkidle" });
await page.waitForSelector("#checkout-step-plan", { timeout: 30000 });

check("hay 4 pasos", (await page.locator('[id^="checkout-step-"]').count()) === 4);
check("paso 3 es Términos y condiciones", (await page.locator("#checkout-step-terms").innerText()).includes("Términos y condiciones"));
check("paso 4 es Pago", (await page.locator("#checkout-step-payment").innerText()).includes("Pago"));
check("sólo el paso 1 abierto al entrar",
    (await stepOpen(page, "plan")) && !(await stepOpen(page, "billing")) && !(await stepOpen(page, "terms")) && !(await stepOpen(page, "payment")));
check("el resumen de la derecha ya no tiene botón de pago",
    !(await page.locator('aside:has-text("Resumen")').innerText()).includes("Enviar pago a revisión"));
await page.screenshot({ path: `${OUT}/checkout-01-inicio.png`, fullPage: true });

// Paso 1 -> 2
await page.locator("#checkout-step-plan").getByRole("button", { name: "Continuar" }).click();
await page.waitForTimeout(400);
check("Continuar cierra el 1 y abre el 2", !(await stepOpen(page, "plan")) && (await stepOpen(page, "billing")));
check("el paso 1 plegado muestra el resumen del plan",
    /·/.test(await page.locator("#checkout-step-plan").innerText()), (await page.locator("#checkout-step-plan").innerText()).replace(/\n/g, " | "));

// Continuar con el paso 2 vacío no debe avanzar
await page.locator("#checkout-step-billing").getByRole("button", { name: "Continuar" }).click();
await page.waitForTimeout(400);
check("no avanza con datos de facturación vacíos", await stepOpen(page, "billing"));

await page.fill("#businessName", "Muebles Quito");
await page.fill("#checkout-taxId", "1790010937001");
await page.fill("#razonSocial", "Muebles Quito S.A.");
await page.fill("#telefono", "0999999999");
await page.fill("#direccion", "Av. Amazonas N12-34");
await page.fill("#adminEmail", "admin@mueblesquito.com");
await page.screenshot({ path: `${OUT}/checkout-02-facturacion.png`, fullPage: true });

await page.locator("#checkout-step-billing").getByRole("button", { name: "Continuar" }).click();
await page.waitForTimeout(400);
check("avanza al paso 3 con los datos completos", !(await stepOpen(page, "billing")) && (await stepOpen(page, "terms")));
check("el paso 2 plegado resume razón social e identificación",
    (await page.locator("#checkout-step-billing").innerText()).includes("Muebles Quito S.A."));

check("los términos avisan que sin aceptar no se puede pagar",
    (await page.locator("#checkout-step-terms").innerText()).toLowerCase().includes("no se habilita ningún método de pago"));
await page.locator("#checkout-step-terms").getByRole("button", { name: "Continuar al pago" }).click();
await page.waitForTimeout(400);
check("no avanza al pago sin aceptar los términos", await stepOpen(page, "terms"));

await page.locator('#checkout-step-terms input[type="checkbox"]').check();
await page.screenshot({ path: `${OUT}/checkout-03-terminos.png`, fullPage: true });
await page.locator("#checkout-step-terms").getByRole("button", { name: "Continuar al pago" }).click();
await page.waitForTimeout(500);
check("avanza al paso 4 tras aceptar", !(await stepOpen(page, "terms")) && (await stepOpen(page, "payment")));
check("el paso 3 plegado dice que están aceptados",
    (await page.locator("#checkout-step-terms").innerText()).includes("Aceptados"));

const paymentText = await page.locator("#checkout-step-payment").innerText();
check("el botón de pago vive dentro del paso 4", paymentText.includes("Enviar pago a revisión"));
check("el paso 4 lista lo que falta", paymentText.includes("Falta completar antes de pagar") && paymentText.includes("comprobante"));
await page.screenshot({ path: `${OUT}/checkout-04-pago.png`, fullPage: true });

// Tarjeta: el botón cambia de etiqueta y ya no exige comprobante
await page.locator("#checkout-step-payment").getByRole("button", { name: /Tarjeta de cr/ }).click();
await page.waitForTimeout(300);
const cardText = await page.locator("#checkout-step-payment").innerText();
check("con tarjeta el botón dice Pagar con tarjeta", cardText.includes("Pagar con tarjeta"));
check("con tarjeta ya no falta el comprobante", !cardText.includes("Falta completar antes de pagar"), cardText.includes("Falta completar antes de pagar") ? "sigue pidiendo algo" : "");
await page.locator("#checkout-step-payment").getByRole("button", { name: /Transferencia bancaria/ }).click();
await page.waitForTimeout(300);

// Volver a un paso ya completado
await page.locator("#checkout-step-plan").locator("button[aria-expanded]").first().click();
await page.waitForTimeout(400);
check("se puede volver a un paso anterior desde su cabecera", (await stepOpen(page, "plan")) && !(await stepOpen(page, "payment")));
check("los datos escritos sobreviven al plegado", (await page.inputValue("#razonSocial")) === "Muebles Quito S.A.");

check("sin errores de consola", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" ~ "));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} comprobaciones OK`);
process.exit(failed.length ? 1 : 0);

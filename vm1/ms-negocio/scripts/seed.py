"""Genera datos de prueba masivos en db_negocio.

Sirve para que los reportes tengan bastante información que procesar y la
comparación 1 Worker vs 2 Workers muestre tiempos reales.

Uso (desde la carpeta ms-negocio, o dentro del contenedor):
    python -m scripts.seed                    # 60 productos + 20 000 ventas
    python -m scripts.seed --ventas 5000      # menos ventas
    python -m scripts.seed --reset            # borra todo y vuelve a generar

En Docker (VM1):
    docker compose exec ms-negocio python -m scripts.seed --reset
"""
import argparse
import random
import time
from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, func, insert, select, text

from app.db import SessionLocal, engine, init_db
from app.models import ESTADO_ANULADA, ESTADO_REGISTRADA, DetalleVenta, Producto, Venta

CATALOGO = {
    "Abarrotes": [
        ("Arroz 1 kg", "1.20"), ("Azúcar 1 kg", "1.10"), ("Aceite vegetal 1 L", "2.80"),
        ("Fideos spaghetti 500 g", "0.95"), ("Harina 1 kg", "1.05"), ("Sal 1 kg", "0.50"),
        ("Atún en lata 170 g", "1.60"), ("Lentejas 500 g", "1.30"), ("Café molido 250 g", "3.90"),
        ("Avena 500 g", "1.45"),
    ],
    "Bebidas": [
        ("Agua mineral 600 ml", "0.70"), ("Gaseosa cola 1.5 L", "1.90"), ("Jugo de naranja 1 L", "2.10"),
        ("Gaseosa limón 500 ml", "0.90"), ("Bebida energética 473 ml", "2.40"), ("Té helado 500 ml", "1.10"),
        ("Agua con gas 1.5 L", "1.15"), ("Néctar de durazno 1 L", "1.85"), ("Cerveza lata 350 ml", "1.50"),
        ("Bebida isotónica 500 ml", "1.35"),
    ],
    "Lácteos": [
        ("Leche entera 1 L", "1.25"), ("Yogur frutilla 1 L", "2.30"), ("Queso fresco 500 g", "4.50"),
        ("Mantequilla 250 g", "2.70"), ("Leche descremada 1 L", "1.30"), ("Queso laminado 250 g", "3.20"),
        ("Manjar 400 g", "2.10"), ("Crema de leche 200 ml", "1.40"), ("Yogur natural 1 L", "2.20"),
        ("Leche chocolatada 200 ml", "0.80"),
    ],
    "Limpieza": [
        ("Detergente 1 kg", "4.20"), ("Lavalozas 500 ml", "1.90"), ("Cloro 1 L", "1.20"),
        ("Esponja doble uso x3", "1.50"), ("Suavizante 1 L", "3.10"), ("Limpiapisos 900 ml", "2.30"),
        ("Papel higiénico x4", "2.60"), ("Toalla de papel x2", "2.40"), ("Bolsas de basura x10", "1.70"),
        ("Jabón de tocador", "0.90"),
    ],
    "Snacks": [
        ("Papas fritas 150 g", "1.80"), ("Galletas de chocolate", "1.10"), ("Maní salado 100 g", "0.95"),
        ("Chocolate en barra 100 g", "1.60"), ("Galletas de soda", "0.85"), ("Gomitas 100 g", "0.90"),
        ("Ramitas 90 g", "0.75"), ("Barra de cereal", "0.60"), ("Palomitas 100 g", "1.25"),
        ("Alfajor", "0.70"),
    ],
    "Panadería": [
        ("Pan marraqueta (kg)", "2.00"), ("Pan de molde 500 g", "2.40"), ("Hallulla (kg)", "2.10"),
        ("Queque de vainilla", "3.50"), ("Tostadas 200 g", "1.60"), ("Medialunas x6", "2.90"),
        ("Pan integral 500 g", "2.70"), ("Bizcochos x6", "1.90"), ("Empanada de queso", "1.30"),
        ("Pan de hamburguesa x6", "2.20"),
    ],
}

CLIENTES = [None] * 6 + ["María", "José", "Ana", "Luis", "Carmen", "Pedro", "Rosa", "Jorge", "Lucía", "Diego"]


def borrar_todo(db) -> None:
    if engine.dialect.name == "postgresql":
        db.execute(text("TRUNCATE detalle_venta, ventas, productos RESTART IDENTITY CASCADE"))
    else:
        db.execute(delete(DetalleVenta))
        db.execute(delete(Venta))
        db.execute(delete(Producto))
    db.commit()


def crear_productos(db, rng: random.Random) -> list[Producto]:
    n = 0
    for categoria, productos in CATALOGO.items():
        for nombre, precio in productos:
            n += 1
            db.add(Producto(
                codigo=f"P-{n:04d}", nombre=nombre, categoria=categoria,
                precio=Decimal(precio), stock=rng.randint(0, 150), activo=True,
            ))
    db.commit()
    return list(db.scalars(select(Producto).where(Producto.activo.is_(True)).order_by(Producto.id)))


def generar_ventas(db, productos: list[Producto], cantidad: int, dias: int, rng: random.Random) -> None:
    # Algunos productos se venden mucho más que otros (así el "top" tiene sentido).
    pesos = [rng.paretovariate(1.5) for _ in productos]
    ahora = datetime.now()
    lote = 1000
    creadas = 0

    while creadas < cantidad:
        n = min(lote, cantidad - creadas)
        cabeceras, lineas_por_venta = [], []
        for _ in range(n):
            fecha = (ahora - timedelta(days=rng.randint(0, dias - 1))).replace(
                hour=rng.randint(8, 21), minute=rng.randint(0, 59), second=rng.randint(0, 59), microsecond=0
            )
            if fecha > ahora:  # hoy, pero a una hora que todavía no llega
                fecha -= timedelta(days=1)
            elegidos = {p.id: p for p in rng.choices(productos, weights=pesos, k=rng.randint(1, 5))}
            lineas, total = [], Decimal("0")
            for p in elegidos.values():
                cant = rng.randint(1, 4)
                subtotal = p.precio * cant
                lineas.append({"producto_id": p.id, "cantidad": cant, "precio_unitario": p.precio, "subtotal": subtotal})
                total += subtotal
            estado = ESTADO_ANULADA if rng.random() < 0.02 else ESTADO_REGISTRADA
            cabeceras.append({"fecha": fecha, "cliente": rng.choice(CLIENTES), "total": total, "estado": estado})
            lineas_por_venta.append(lineas)

        ids = db.scalars(
            insert(Venta).returning(Venta.id, sort_by_parameter_order=True), cabeceras
        ).all()
        detalle = [dict(linea, venta_id=vid) for vid, lineas in zip(ids, lineas_por_venta) for linea in lineas]
        db.execute(insert(DetalleVenta), detalle)
        db.commit()
        creadas += n
        print(f"  {creadas}/{cantidad} ventas")


def main() -> None:
    parser = argparse.ArgumentParser(description="Genera datos de prueba para Tienda Express")
    parser.add_argument("--ventas", type=int, default=20000, help="Cantidad de ventas a generar")
    parser.add_argument("--dias", type=int, default=365, help="Repartir las ventas en los últimos N días")
    parser.add_argument("--reset", action="store_true", help="Borrar productos y ventas antes de generar")
    parser.add_argument("--semilla", type=int, default=42, help="Semilla aleatoria (mismos datos cada vez)")
    args = parser.parse_args()

    init_db()
    rng = random.Random(args.semilla)
    inicio = time.perf_counter()

    with SessionLocal() as db:
        if args.reset:
            print("Borrando datos existentes...")
            borrar_todo(db)

        productos = list(db.scalars(select(Producto).where(Producto.activo.is_(True)).order_by(Producto.id)))
        if not productos:
            productos = crear_productos(db, rng)
            print(f"Productos creados: {len(productos)}")
        else:
            print(f"Usando {len(productos)} productos existentes")

        print(f"Generando {args.ventas} ventas...")
        generar_ventas(db, productos, args.ventas, args.dias, rng)

        total_ventas = db.scalar(select(func.count()).select_from(Venta))
        total_lineas = db.scalar(select(func.count()).select_from(DetalleVenta))

    print(f"Listo en {time.perf_counter() - inicio:.1f} s -> ventas: {total_ventas}, líneas de detalle: {total_lineas}")


if __name__ == "__main__":
    main()

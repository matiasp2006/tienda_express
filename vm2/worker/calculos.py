"""Procesamiento real de los reportes.

Funciones puras: reciben las ventas/productos ya descargados de ms-negocio y
devuelven el resultado (dict JSON) con el formato documentado en README.md.
Los montos se suman con Decimal para no acumular errores de punto flotante.
"""
from collections import defaultdict
from decimal import Decimal

CENTAVOS = Decimal("0.01")


def _d(valor) -> Decimal:
    return Decimal(str(valor))


def _monto(valor: Decimal) -> float:
    return float(valor.quantize(CENTAVOS))


def ventas_totales(ventas, parametros: dict) -> dict:
    num = 0
    total = Decimal("0")
    maxima = minima = None
    por_dia = defaultdict(lambda: {"num_ventas": 0, "total": Decimal("0")})

    for v in ventas:
        monto = _d(v["total"])
        num += 1
        total += monto
        maxima = monto if maxima is None or monto > maxima else maxima
        minima = monto if minima is None or monto < minima else minima
        dia = por_dia[v["fecha"][:10]]
        dia["num_ventas"] += 1
        dia["total"] += monto

    return {
        "desde": parametros["desde"],
        "hasta": parametros["hasta"],
        "num_ventas": num,
        "total_vendido": _monto(total),
        "ticket_promedio": _monto(total / num) if num else 0.0,
        "venta_maxima": _monto(maxima) if maxima is not None else None,
        "venta_minima": _monto(minima) if minima is not None else None,
        "por_dia": [
            {"fecha": fecha, "num_ventas": d["num_ventas"], "total": _monto(d["total"])}
            for fecha, d in sorted(por_dia.items())
        ],
    }


def _acumular_productos(ventas) -> dict:
    productos = {}
    for v in ventas:
        for item in v["items"]:
            p = productos.setdefault(item["producto_id"], {
                "producto_id": item["producto_id"],
                "codigo": item["codigo"],
                "nombre": item["nombre"],
                "categoria": item["categoria"],
                "unidades": 0,
                "ingresos": Decimal("0"),
            })
            p["unidades"] += item["cantidad"]
            p["ingresos"] += _d(item["subtotal"])
    return productos


def top_productos(ventas, parametros: dict) -> dict:
    productos = list(_acumular_productos(ventas).values())
    limite = parametros["limite"]

    def salida(lista):
        return [dict(p, ingresos=_monto(p["ingresos"])) for p in lista[:limite]]

    return {
        "desde": parametros["desde"],
        "hasta": parametros["hasta"],
        "por_unidades": salida(sorted(productos, key=lambda p: (-p["unidades"], p["producto_id"]))),
        "por_ingresos": salida(sorted(productos, key=lambda p: (-p["ingresos"], p["producto_id"]))),
    }


def ventas_por_categoria(ventas, parametros: dict) -> dict:
    categorias = defaultdict(lambda: {"ingresos": Decimal("0"), "unidades": 0})
    total = Decimal("0")
    for v in ventas:
        for item in v["items"]:
            c = categorias[item["categoria"]]
            subtotal = _d(item["subtotal"])
            c["ingresos"] += subtotal
            c["unidades"] += item["cantidad"]
            total += subtotal

    filas = [
        {
            "categoria": nombre,
            "ingresos": _monto(c["ingresos"]),
            "unidades": c["unidades"],
            "porcentaje": float((c["ingresos"] * 100 / total).quantize(CENTAVOS)) if total else 0.0,
        }
        for nombre, c in categorias.items()
    ]
    filas.sort(key=lambda f: (-f["ingresos"], f["categoria"]))
    return {
        "desde": parametros["desde"],
        "hasta": parametros["hasta"],
        "total_ingresos": _monto(total),
        "categorias": filas,
    }


def inventario(productos, parametros: dict) -> dict:
    umbral = parametros["umbral"]
    productos = list(productos)
    por_categoria = defaultdict(lambda: {"productos": 0, "unidades": 0, "valor": Decimal("0")})
    valor_total = Decimal("0")
    unidades = 0
    stock_bajo = []

    for p in productos:
        valor = _d(p["precio"]) * p["stock"]
        valor_total += valor
        unidades += p["stock"]
        c = por_categoria[p["categoria"]]
        c["productos"] += 1
        c["unidades"] += p["stock"]
        c["valor"] += valor
        if p["stock"] <= umbral:
            stock_bajo.append({k: p[k] for k in ("codigo", "nombre", "categoria", "stock", "precio")})

    stock_bajo.sort(key=lambda p: (p["stock"], p["codigo"]))
    return {
        "umbral": umbral,
        "total_productos": len(productos),
        "unidades_totales": unidades,
        "valor_total": _monto(valor_total),
        "stock_bajo": stock_bajo,
        "por_categoria": sorted(
            ({"categoria": k, "productos": c["productos"], "unidades": c["unidades"], "valor": _monto(c["valor"])}
             for k, c in por_categoria.items()),
            key=lambda c: (-c["valor"], c["categoria"]),
        ),
    }


def ejecutar(tipo: str, parametros: dict, negocio) -> dict:
    """Descarga de ms-negocio los datos que necesita el reporte y lo calcula."""
    if tipo == "VENTAS_TOTALES":
        # Solo necesita las cabeceras (total y fecha), no las líneas de detalle.
        return ventas_totales(negocio.ventas(parametros["desde"], parametros["hasta"], detalle=False), parametros)
    if tipo == "TOP_PRODUCTOS":
        return top_productos(negocio.ventas(parametros["desde"], parametros["hasta"]), parametros)
    if tipo == "VENTAS_POR_CATEGORIA":
        return ventas_por_categoria(negocio.ventas(parametros["desde"], parametros["hasta"]), parametros)
    if tipo == "INVENTARIO":
        return inventario(negocio.productos(), parametros)
    raise ValueError(f"Tipo de reporte desconocido: {tipo}")

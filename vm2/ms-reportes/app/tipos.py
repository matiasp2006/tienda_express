"""Catálogo de tipos de reporte y validación de sus parámetros.

Los parámetros se guardan ya normalizados (con valores por defecto aplicados),
así el Worker recibe siempre datos completos y válidos.
"""
from datetime import date, timedelta

TIPOS = {
    "VENTAS_TOTALES": {
        "nombre": "Ventas totales",
        "descripcion": "Número de ventas, total vendido, ticket promedio, venta máxima/mínima y total por día.",
        "parametros": ["desde", "hasta"],
    },
    "TOP_PRODUCTOS": {
        "nombre": "Productos más vendidos",
        "descripcion": "Ranking de productos por unidades vendidas y por ingresos.",
        "parametros": ["desde", "hasta", "limite"],
    },
    "VENTAS_POR_CATEGORIA": {
        "nombre": "Ventas por categoría",
        "descripcion": "Ingresos, unidades y porcentaje de participación de cada categoría.",
        "parametros": ["desde", "hasta"],
    },
    "INVENTARIO": {
        "nombre": "Inventario y stock bajo",
        "descripcion": "Productos con stock bajo el umbral, valor del inventario total y por categoría.",
        "parametros": ["umbral"],
    },
}

PARAMETROS = {
    "desde": {"tipo": "fecha", "descripcion": "Fecha inicial (AAAA-MM-DD). Por defecto: hace 365 días."},
    "hasta": {"tipo": "fecha", "descripcion": "Fecha final (AAAA-MM-DD). Por defecto: hoy."},
    "limite": {"tipo": "entero", "min": 1, "max": 100, "defecto": 10,
               "descripcion": "Cantidad de productos del ranking."},
    "umbral": {"tipo": "entero", "min": 0, "max": 100000, "defecto": 10,
               "descripcion": "Stock igual o menor a este valor se considera bajo."},
}


def catalogo() -> list[dict]:
    """Descripción de los tipos para el frontend (GET /tipos)."""
    return [
        {
            "tipo": clave,
            "nombre": info["nombre"],
            "descripcion": info["descripcion"],
            "parametros": [dict(nombre=p, **PARAMETROS[p]) for p in info["parametros"]],
        }
        for clave, info in TIPOS.items()
    ]


def _fecha(nombre: str, valor) -> date:
    try:
        return date.fromisoformat(str(valor))
    except ValueError:
        raise ValueError(f"'{nombre}' debe ser una fecha AAAA-MM-DD") from None


def _entero(nombre: str, valor) -> int:
    regla = PARAMETROS[nombre]
    if isinstance(valor, bool):
        raise ValueError(f"'{nombre}' debe ser un número entero")
    try:
        numero = int(valor)
    except (TypeError, ValueError):
        raise ValueError(f"'{nombre}' debe ser un número entero") from None
    if not regla["min"] <= numero <= regla["max"]:
        raise ValueError(f"'{nombre}' debe estar entre {regla['min']} y {regla['max']}")
    return numero


def normalizar_parametros(tipo: str, parametros: dict | None) -> dict:
    """Valida los parámetros de un tipo de reporte. Lanza ValueError si algo está mal."""
    if tipo not in TIPOS:
        raise ValueError(f"Tipo de reporte no válido: {tipo}. Opciones: {', '.join(TIPOS)}")
    parametros = {k: v for k, v in (parametros or {}).items() if v not in (None, "")}
    permitidos = TIPOS[tipo]["parametros"]
    sobrantes = set(parametros) - set(permitidos)
    if sobrantes:
        raise ValueError(f"Parámetros no válidos para {tipo}: {', '.join(sorted(sobrantes))}")

    resultado = {}
    if "desde" in permitidos:
        hoy = date.today()
        hasta = _fecha("hasta", parametros["hasta"]) if "hasta" in parametros else hoy
        desde = _fecha("desde", parametros["desde"]) if "desde" in parametros else hasta - timedelta(days=365)
        if desde > hasta:
            raise ValueError("'desde' no puede ser posterior a 'hasta'")
        resultado["desde"] = desde.isoformat()
        resultado["hasta"] = hasta.isoformat()
    for nombre in ("limite", "umbral"):
        if nombre in permitidos:
            resultado[nombre] = _entero(nombre, parametros.get(nombre, PARAMETROS[nombre]["defecto"]))
    return resultado

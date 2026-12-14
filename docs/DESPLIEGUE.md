# Despliegue en las 2 máquinas virtuales

Guía paso a paso para dejar Tienda Express funcionando en VirtualBox.

| | VM1 · Nodo de aplicación | VM2 · Nodo de procesamiento |
|---|---|---|
| IP (Host-only) | `192.168.56.10` | `192.168.56.20` |
| CPU / RAM / Disco | 2 vCPU · 4 GB · 25 GB | 2 vCPU · 3 GB · 20 GB |
| Contenedores | postgres, ms-negocio, api-gateway, frontend | rabbitmq, ms-reportes, worker1, worker2 |
| Carpeta | `tienda-express/vm1` | `tienda-express/vm2` |

Orden: **VM1 primero** (tiene la base de datos), después **VM2**.

---

## 1. Red Host-only en VirtualBox (en Windows, una sola vez)

1. VirtualBox → **Archivo → Herramientas → Administrador de red** → pestaña **Redes solo-anfitrión**.
2. Si no existe, **Crear**. Debe quedar con IP `192.168.56.1` y máscara `255.255.255.0`.

## 2. Crear las dos VMs

Para cada VM (nombres sugeridos `tienda-vm1` y `tienda-vm2`):

1. **Nueva** → Linux / Ubuntu (64-bit), con los recursos de la tabla de arriba.
2. **Configuración → Red**:
   - Adaptador 1: **NAT** (internet para instalar paquetes y descargar imágenes).
   - Adaptador 2: **Adaptador solo-anfitrión** → la red del paso 1.
3. Instalar **Ubuntu Server 24.04** con la ISO. Durante la instalación:
   - Nombre del servidor: `tienda-vm1` / `tienda-vm2`.
   - Marcar **Install OpenSSH server** (así puedes copiar y pegar comandos desde Windows por SSH).
   - **No** instales Docker desde el menú "Featured snaps": se instala en el paso 4.

## 3. IP fija en el adaptador Host-only (en cada VM)

```bash
ip a                     # identificar la 2.ª interfaz (normalmente enp0s8)
```

Copia el archivo de `infra/netplan/` que corresponde (o créalo con `sudo nano`):

```bash
sudo nano /etc/netplan/60-hostonly.yaml
```

VM1:

```yaml
network:
  version: 2
  ethernets:
    enp0s8:
      dhcp4: false
      addresses:
        - 192.168.56.10/24
```

En VM2 lo mismo con `192.168.56.20/24`. Luego:

```bash
sudo chmod 600 /etc/netplan/60-hostonly.yaml
sudo netplan apply
ip a show enp0s8         # debe mostrar la IP
```

Zona horaria (para que las fechas de las ventas salgan con la hora local), cambiando por la tuya:

```bash
sudo timedatectl set-timezone America/Santiago
```

Desde Windows ya puedes conectarte por SSH:

```powershell
ssh usuario@192.168.56.10
```

## 4. Instalar Docker Engine y Docker Compose (en cada VM)

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
```

Cierra la sesión y vuelve a entrar (para usar `docker` sin `sudo`). Comprueba:

```bash
docker --version
docker compose version
```

## 5. Copiar el proyecto a cada VM

**Opción A — Git (recomendada, Git es tecnología obligatoria):** sube el proyecto a un repositorio
(GitHub, GitLab...) y en cada VM:

```bash
git clone <url-del-repositorio> tienda-express
```

**Opción B — Copia directa desde Windows** (en PowerShell, en la carpeta que contiene `tienda-express`):

```powershell
tar --exclude=node_modules --exclude=dist --exclude=__pycache__ -czf tienda-express.tgz tienda-express
```

```powershell
scp tienda-express.tgz usuario@192.168.56.10:~
```

```powershell
scp tienda-express.tgz usuario@192.168.56.20:~
```

Y en cada VM: `tar -xzf tienda-express.tgz`

## 6. Levantar VM1

```bash
cd ~/tienda-express/vm1
cp .env.example .env
nano .env                       # cambia las claves (solo letras y números)
docker compose up -d --build    # la primera vez tarda varios minutos (compila React)
docker compose ps               # los 4 contenedores "running" / "healthy"
```

Cargar los datos de prueba (60 productos y 20 000 ventas):

```bash
docker compose exec ms-negocio python -m scripts.seed --reset
```

Comprobar:

```bash
curl http://localhost:8001/health
curl "http://localhost:8000/api/productos?size=2"
```

## 7. Levantar VM2

```bash
cd ~/tienda-express/vm2
cp .env.example .env
nano .env        # REPORTES_DB_PASSWORD igual que en VM1; elige la clave de RabbitMQ
docker compose up -d --build
docker compose ps
docker compose logs -f worker1 worker2     # "Conectado a RabbitMQ; esperando tareas..."  (Ctrl+C para salir)
```

Comprobar que VM2 llega a VM1 y al revés:

```bash
ping -c 2 192.168.56.10
curl http://192.168.56.10:8001/health        # ms-negocio desde VM2 (lo usan los Workers)
curl http://localhost:8002/health            # ms-reportes: bd ok + rabbitmq con workers_conectados: 2
```

## 8. Usar la aplicación

Desde el navegador de Windows:

| Qué | URL |
|---|---|
| Aplicación | `http://192.168.56.10` |
| Panel de RabbitMQ | `http://192.168.56.20:15672` (usuario y clave del `.env` de VM2) |
| Swagger ms-negocio | `http://192.168.56.10:8001/docs` |
| Swagger ms-reportes | `http://192.168.56.20:8002/docs` |

La pantalla **Inicio** debe mostrar los 3 servicios en verde y **Workers conectados: 2**.

## 9. Comandos del día a día

| Acción | Comando (en la carpeta `vm1` o `vm2`) |
|---|---|
| Ver estado | `docker compose ps` |
| Ver logs | `docker compose logs -f <servicio>` |
| Apagar todo (conserva datos) | `docker compose down` |
| Encender | `docker compose up -d` |
| Recompilar tras cambiar código | `docker compose up -d --build` |
| Detener / encender un Worker | `docker compose stop worker1` · `docker compose start worker1` |
| Borrar TODO, incluidos los datos | `docker compose down -v` (cuidado: borra la BD o la cola) |

Al reiniciar las VMs los contenedores vuelven a arrancar solos (`restart: unless-stopped`),
salvo los que se detuvieron a mano con `stop`.

## 10. Problemas frecuentes

| Síntoma | Causa probable / solución |
|---|---|
| `ping` entre VMs no responde | Adaptador 2 no es Host-only, o netplan sin aplicar. Revisar `ip a` en ambas. |
| ms-reportes reinicia con error de BD | VM1 apagada, clave `REPORTES_DB_PASSWORD` distinta en los dos `.env`, o el puerto 5432 bloqueado. Probar desde VM2: `nc -zv 192.168.56.10 5432` |
| Cambié una clave en `.env` de VM1 y PostgreSQL no la toma | El script de inicio solo corre con el volumen vacío. Borrar datos: `docker compose down -v` y volver a levantar (se pierde la BD). |
| Inicio muestra ms-reportes "caído" | VM2 apagada o contenedor detenido: en VM2 `docker compose ps`. |
| Reportes quedan en PENDIENTE | No hay Workers: `docker compose ps` y `logs worker1` en VM2. |
| Reportes en ERROR "ms-negocio no disponible" | VM2 no llega a VM1:8001. Probar `curl http://192.168.56.10:8001/health` desde VM2. |
| Firewall activo (`sudo ufw status` = active) | Permitir puertos: VM1 `80 8000 8001 5432`; VM2 `8002 15672`. Ej.: `sudo ufw allow 8001/tcp` |
| Error de RAM al compilar el frontend | Subir VM1 a 4 GB o compilar una vez con los demás contenedores detenidos. |

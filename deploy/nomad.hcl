# Publicado pelo GitHub Actions a cada versão. O banco e a DATABASE_URL já existem no servidor.
variable "imagem" {
  type = string
}

variable "registro_usuario" {
  type = string
}

variable "registro_senha" {
  type = string
}

job "ladrilho" {
  namespace = "ladrilho"

  # As mesas vivem na memória do processo: só uma instância recebe jogadores.
  group "app" {
    count = 1

    network {
      port "http" {
        to           = 3001
        host_network = "local"
      }
    }

    # A versão nova sobe ao lado, sem visitas, e só assume quando /health responde. Se não responder, a atual fica.
    update {
      canary            = 1
      auto_promote      = true
      auto_revert       = true
      min_healthy_time  = "5s"
      healthy_deadline  = "2m"
      progress_deadline = "3m"
    }

    # Nunca desiste: depois de um reinício da máquina, o banco pode demorar mais que o jogo.
    restart {
      attempts = 5
      interval = "2m"
      delay    = "5s"
      mode     = "delay"
    }

    task "app" {
      driver       = "docker"
      kill_timeout = "15s"
      # Tempo para o Traefik parar de mandar visitas antes de o processo sair.
      shutdown_delay = "5s"

      config {
        image        = var.imagem
        network_mode = "proj-ladrilho"
        ports        = ["http"]

        auth {
          username = var.registro_usuario
          password = var.registro_senha
        }
      }

      template {
        destination = "secrets/app.env"
        env         = true
        data        = "{{ with nomadVar \"nomad/jobs/ladrilho\" }}DATABASE_URL={{ .DATABASE_URL }}{{ end }}"
      }

      service {
        name     = "ladrilho"
        provider = "nomad"
        port     = "http"
        tags = [
          "traefik.enable=true",
          "traefik.http.routers.ladrilho.rule=Host(`ladrilho.genesluna.dev`)",
          # Só texto: fontes e imagens já são comprimidas, e recomprimir gastaria processador à toa.
          "traefik.http.routers.ladrilho.middlewares=ladrilho-comprime",
          "traefik.http.middlewares.ladrilho-comprime.compress.includedcontenttypes=text/html,text/css,text/javascript,application/json,image/svg+xml",
        ]
        # Sem "traefik.enable", a versão em prova não recebe visitas. Com "=false", o Traefik esconderia as duas.
        canary_tags = ["em-prova"]

        # Só responde depois das migrações e da carga de palavras.
        check {
          type     = "http"
          path     = "/health"
          interval = "5s"
          timeout  = "3s"
        }
      }

      resources {
        cpu    = 500
        memory = 512
      }
    }
  }
}

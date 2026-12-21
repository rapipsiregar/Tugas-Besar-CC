pipeline {
    agent any

    environment {
        SCALE_REPLICAS = '2'
        APP_URL        = 'http://localhost:8080'
    }

    stages {
        stage('Checkout SCM') {
            steps {
                echo '=== Stage 1: Menarik kode sumber terbaru dari GitHub ==='
                checkout scm
            }
        }

        stage('Syntax & Integrity Test') {
            steps {
                echo '=== Stage 2: Validasi sintaksis Python & konfigurasi Docker Compose ==='
                script {
                    if (isUnix()) {
                        sh '''
                            python3 -m py_compile backend/app.py backend/tests/test_api.py
                            if python3 -c "import flask" >/dev/null 2>&1; then
                                python3 -m unittest discover -s backend/tests -p "test_*.py" -v
                            fi
                            docker compose config -q
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = "Stop"
                            if (Get-Command py -ErrorAction SilentlyContinue) {
                                py -m py_compile backend/app.py backend/tests/test_api.py
                            } else {
                                python -m py_compile backend/app.py backend/tests/test_api.py
                            }
                            docker compose config -q
                        '''
                    }
                }
            }
        }

        stage('Build & Scale Deploy') {
            steps {
                echo "=== Stage 3: Build image & jalankan klaster dengan ${SCALE_REPLICAS} replika backend ==="
                script {
                    if (isUnix()) {
                        sh '''
                            docker compose up -d --build --scale backend=${SCALE_REPLICAS}
                            docker compose exec -T backend python -m unittest discover -s tests -p "test_*.py" -v
                            docker compose restart nginx
                            docker compose ps
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = "Stop"
                            docker compose up -d --build --scale backend=$env:SCALE_REPLICAS
                            docker compose exec -T backend python -m unittest discover -s tests -p "test_*.py" -v
                            docker compose restart nginx
                            docker compose ps
                        '''
                    }
                }
            }
        }

        stage('Health Check Verification') {
            steps {
                echo '=== Stage 4: Verifikasi endpoint melalui Nginx Load Balancer ==='
                script {
                    if (isUnix()) {
                        sh '''
                            for i in $(seq 1 15); do
                                if curl -fsS "${APP_URL}/health" > /dev/null; then
                                    echo "Nginx & Backend sehat pada percobaan ke-$i"
                                    break
                                fi
                                if [ "$i" -eq 15 ]; then
                                    echo "Gagal melewati health check!"
                                    exit 1
                                fi
                                sleep 2
                            done
                            curl -fsS "${APP_URL}/health"
                            echo ""
                            curl -fsS "${APP_URL}/rooms" > /dev/null
                            for r in $(seq 1 6); do
                                curl -sS -D - "${APP_URL}/health?hc=$r" -o /dev/null | grep -i "X-Handled-By" || true
                            done
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = "Stop"
                            $healthy = $false
                            for ($i = 1; $i -le 15; $i++) {
                                try {
                                    curl.exe -fsS "$env:APP_URL/health" | Out-Null
                                    if ($LASTEXITCODE -eq 0) { $healthy = $true; break }
                                } catch {}
                                Start-Sleep -Seconds 2
                            }
                            if (-not $healthy) { throw "Gagal melewati health check!" }
                            curl.exe -fsS "$env:APP_URL/health"
                            curl.exe -fsS "$env:APP_URL/rooms" | Out-Null
                            1..6 | ForEach-Object {
                                $resp = Invoke-WebRequest -Uri "$env:APP_URL/health?hc=$_" -UseBasicParsing
                                Write-Host "Req #$_ -> X-Handled-By: $($resp.Headers['X-Handled-By'])"
                            }
                        '''
                    }
                }
            }
        }
    }

    post {
        success {
            echo 'Pipeline CI/CD sukses! Aplikasi Reservasi Ruang Rapat & Studio aktif.'
        }
        failure {
            echo 'Pipeline gagal! Periksa log stage yang error.'
        }
    }
}

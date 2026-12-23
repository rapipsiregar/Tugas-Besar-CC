pipeline {
    agent any

    triggers {
        githubPush()
    }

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
                                tmp_db=$(mktemp "${TMPDIR:-/tmp}/ruangku-ci-XXXXXX.db")
                                trap 'rm -f "$tmp_db" "${tmp_db}-wal" "${tmp_db}-shm"' EXIT
                                DB_PATH="$tmp_db" python3 -m unittest discover -s backend/tests -p "test_*.py" -v
                            fi
                            docker compose config -q
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = "Stop"
                            $py = if (Get-Command py -ErrorAction SilentlyContinue) { "py" } else { "python" }
                            & $py -m py_compile backend/app.py backend/tests/test_api.py
                            if ($LASTEXITCODE -ne 0) { throw "Validasi sintaks Python gagal!" }
                            & $py -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('flask') else 1)"
                            if ($LASTEXITCODE -eq 0) {
                                $tmpDb = Join-Path ([System.IO.Path]::GetTempPath()) "ruangku-ci-$([guid]::NewGuid().ToString('N')).db"
                                $prevDb = $env:DB_PATH
                                $env:DB_PATH = $tmpDb
                                try {
                                    & $py -m unittest discover -s backend/tests -p "test_*.py" -v
                                    if ($LASTEXITCODE -ne 0) { throw "Unit test backend gagal!" }
                                } finally {
                                    $env:DB_PATH = $prevDb
                                    Remove-Item -Path "$tmpDb","$tmpDb-wal","$tmpDb-shm" -Force -ErrorAction SilentlyContinue
                                }
                            } else {
                                Write-Host "Flask tidak terpasang di host; unit test akan dijalankan di container pada Stage 3."
                            }
                            docker compose config -q
                            if ($LASTEXITCODE -ne 0) { throw "Validasi docker compose gagal!" }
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
                            seen=""
                            for r in $(seq 1 6); do
                                header_val=$(curl -fsS -D - "${APP_URL}/health?hc=$r" -o /dev/null | grep -i '^x-handled-by:' | head -n 1 | cut -d':' -f2- | tr -d '\r' | xargs || true)
                                if [ -z "$header_val" ]; then
                                    echo "Gagal: header X-Handled-By tidak ditemukan pada permintaan ke-$r!"
                                    exit 1
                                fi
                                echo "Req #$r -> X-Handled-By: $header_val"
                                seen="${seen}${header_val}
"
                            done
                            unique_count=$(printf "%s" "$seen" | sort -u | grep -c .)
                            echo "Jumlah replika unik yang merespons: $unique_count"
                            if [ "$SCALE_REPLICAS" -ge 2 ] && [ "$unique_count" -lt 2 ]; then
                                echo "Gagal: load balancing belum terbagi ke minimal 2 replika!"
                                exit 1
                            fi
                        '''
                    } else {
                        powershell '''
                            $ErrorActionPreference = "Stop"
                            $ProgressPreference = "SilentlyContinue"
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
                            $seen = @()
                            foreach ($r in 1..6) {
                                $resp = Invoke-WebRequest -Uri "$env:APP_URL/health?hc=$r" -UseBasicParsing
                                $handler = "$($resp.Headers['X-Handled-By'])".Trim()
                                if ([string]::IsNullOrWhiteSpace($handler)) {
                                    throw "Gagal: header X-Handled-By tidak ditemukan pada permintaan ke-$r!"
                                }
                                Write-Host "Req #$r -> X-Handled-By: $handler"
                                $seen += $handler
                            }
                            $unique = @($seen | Select-Object -Unique)
                            Write-Host "Jumlah replika unik yang merespons: $($unique.Count)"
                            if ([int]$env:SCALE_REPLICAS -ge 2 -and $unique.Count -lt 2) {
                                throw "Gagal: load balancing belum terbagi ke minimal 2 replika!"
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

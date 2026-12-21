pipeline {
    agent any

    environment {
        COMPOSE_PROJECT_NAME = 'tubes-cc-reservasi'
        SCALE_REPLICAS       = '2'
        APP_URL              = 'http://localhost:8080'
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
                echo '=== Stage 2: Validasi sintaksis Python, Unit Test, & Compose Config ==='
                sh '''
                    python3 -m py_compile backend/app.py backend/tests/test_api.py
                    python3 -m unittest discover -s backend/tests -p "test_*.py" -v
                    docker compose config -q
                '''
            }
        }

        stage('Build & Scale Deploy') {
            steps {
                echo "=== Stage 3: Build image & jalankan klaster dengan ${SCALE_REPLICAS} replika backend ==="
                sh '''
                    docker compose up -d --build --scale backend=${SCALE_REPLICAS}
                    docker compose restart nginx
                    docker compose ps
                '''
            }
        }

        stage('Health Check Verification') {
            steps {
                echo '=== Stage 4: Verifikasi endpoint melalui Nginx Load Balancer ==='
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

                    echo "=== Uji distribusi Round Robin (X-Handled-By) ==="
                    for r in $(seq 1 6); do
                        curl -sS -D - "${APP_URL}/health" -o /dev/null | grep -i "X-Handled-By" || true
                    done
                '''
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

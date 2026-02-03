import os
import shutil
import subprocess
import sys

# Paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INPUT_DIR = os.path.join(BASE_DIR, 'translator', 'output')
W3STRINGS_EXE = os.path.join(BASE_DIR, 'w3strings.exe')
OUTPUT_DIR = os.path.join(BASE_DIR, 'encoded_output')

# Meta header yang diperlukan untuk encoding
META_HEADER = ';meta[language=en]'

def find_csv_files(directory):
    """Recursively find all .csv files in a directory."""
    csv_files = []
    for root, dirs, files in os.walk(directory):
        for file in files:
            if file.endswith('.csv'):
                csv_files.append(os.path.join(root, file))
    return csv_files

def add_meta_header_if_missing(file_path):
    """Add meta header at the beginning of CSV if not present."""
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # Check if meta header already exists
    if content.startswith(';meta[language='):
        return False  # Already has meta header
    
    # Add meta header at the beginning
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(META_HEADER + '\n' + content)
    
    return True  # Header was added

def main():
    # Cek keberadaan w3strings.exe
    if not os.path.exists(W3STRINGS_EXE):
        print(f"Error: w3strings.exe tidak ditemukan di {W3STRINGS_EXE}")
        return

    # Cek keberadaan folder input
    if not os.path.exists(INPUT_DIR):
        print(f"Error: folder input {INPUT_DIR} tidak ditemukan.")
        return

    # Buat folder output jika belum ada
    if not os.path.exists(OUTPUT_DIR):
        print(f"Membuat folder output: {OUTPUT_DIR}")
        os.makedirs(OUTPUT_DIR)

    # Temukan semua file CSV
    csv_files = find_csv_files(INPUT_DIR)
    print(f"Ditemukan {len(csv_files)} file CSV untuk di-encode.\n")

    success_count = 0
    fail_count = 0
    failed_files = []

    for csv_path in csv_files:
        # Hitung relative path dari INPUT_DIR
        relative_path = os.path.relpath(csv_path, INPUT_DIR)
        relative_dir = os.path.dirname(relative_path)
        filename = os.path.basename(csv_path)
        
        # Buat folder output dengan struktur yang sama
        target_dir = os.path.join(OUTPUT_DIR, relative_dir)
        if not os.path.exists(target_dir):
            os.makedirs(target_dir)
        
        # Copy file CSV ke folder target
        target_csv_path = os.path.join(target_dir, filename)
        shutil.copy2(csv_path, target_csv_path)
        
        # Tambahkan meta header jika belum ada
        add_meta_header_if_missing(target_csv_path)
        
        # Encode file
        try:
            result = subprocess.run(
                [W3STRINGS_EXE, '--encode', filename, '--force-ignore-id-space-check-i-know-what-i-am-doing'], 
                cwd=target_dir, 
                check=True,
                capture_output=True,
                text=True,
                encoding='utf-8',
                errors='replace'
            )
            
            # Rename output file: en.w3strings.csv.w3strings -> en.w3strings
            # w3strings.exe creates: {filename}.w3strings dari input {filename}
            encoded_file = os.path.join(target_dir, filename + '.w3strings')
            final_file = os.path.join(target_dir, filename.replace('.csv', ''))
            
            if os.path.exists(encoded_file):
                if os.path.exists(final_file):
                    os.remove(final_file)
                os.rename(encoded_file, final_file)
            
            # Hapus file CSV dan .ws yang tidak diperlukan
            if os.path.exists(target_csv_path):
                os.remove(target_csv_path)
            ws_file = os.path.join(target_dir, filename + '.w3strings.ws')
            if os.path.exists(ws_file):
                os.remove(ws_file)
            
            print(f"[OK] {relative_path}")
            success_count += 1
            
        except subprocess.CalledProcessError as e:
            print(f"[FAIL] {relative_path}")
            # Extract error line from stderr
            if e.stderr:
                for line in e.stderr.split('\n'):
                    if 'ERROR' in line or 'error' in line:
                        print(f"       Error: {line.strip()}")
            failed_files.append(relative_path)
            fail_count += 1
        except Exception as e:
            print(f"[FAIL] {relative_path} - {e}")
            failed_files.append(relative_path)
            fail_count += 1

    print("\n" + "=" * 50)
    print(f"Proses Encoding Selesai!")
    print(f"   Berhasil: {success_count}")
    print(f"   Gagal: {fail_count}")
    
    if failed_files:
        print(f"\nFile yang gagal:")
        for f in failed_files:
            print(f"   - {f}")
    
    print(f"\nOutput: {OUTPUT_DIR}")
    print("=" * 50)

if __name__ == "__main__":
    main()

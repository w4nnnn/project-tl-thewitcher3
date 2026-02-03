import os
import shutil
import subprocess

# Paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INPUT_FILE = os.path.join(BASE_DIR, 'path-w3string.txt')
W3STRINGS_EXE = os.path.join(BASE_DIR, 'w3strings.exe')
OUTPUT_DIR = os.path.join(BASE_DIR, 'decoded_output')

def main():
    # Buat folder output jika belum ada
    if not os.path.exists(OUTPUT_DIR):
        print(f"Membuat folder output: {OUTPUT_DIR}")
        os.makedirs(OUTPUT_DIR)
    
    # Cek keberadaan w3strings.exe
    if not os.path.exists(W3STRINGS_EXE):
        print(f"Error: w3strings.exe tidak ditemukan di {W3STRINGS_EXE}")
        return

    # Cek keberadaan file list
    if not os.path.exists(INPUT_FILE):
        print(f"Error: list file {INPUT_FILE} tidak ditemukan.")
        return

    with open(INPUT_FILE, 'r') as f:
        lines = f.readlines()

    print(f"Ditemukan {len(lines)} baris path file.")

    for line in lines:
        original_path = line.strip().strip('"')
        if not original_path:
            continue
        
        if not os.path.exists(original_path):
            print(f"Warning: File source tidak ditemukan: {original_path}")
            continue
            
        # Logika struktur direktori:
        # Coba temukan 'The Witcher 3', 'content', atau 'dlc' untuk memulai struktur folder
        parts = os.path.normpath(original_path).split(os.sep)
        lower_parts = [p.lower() for p in parts]
        
        rel_start_index = -1
        
        if 'the witcher 3' in lower_parts:
             # Ambil struktur setelah 'The Witcher 3'
             rel_start_index = lower_parts.index('the witcher 3') + 1
        else:
            # Fallback: cari 'content' atau 'dlc' pertama
            for i, part in enumerate(lower_parts):
                if part in ['content', 'dlc', 'mods']:
                    rel_start_index = i
                    break
        
        if rel_start_index != -1 and rel_start_index < len(parts)-1:
            # Ambil folder-folder dari start index sampai sebelum filename
            relative_dirs = parts[rel_start_index:-1]
            relative_path = os.path.join(*relative_dirs)
        else:
            # Jika tidak dikenali, gunakan folder parent saja
            relative_path = parts[-2]
            
        target_dir = os.path.join(OUTPUT_DIR, relative_path)
        
        if not os.path.exists(target_dir):
            os.makedirs(target_dir)
            
        filename = parts[-1]
        target_file_path = os.path.join(target_dir, filename)
        
        # Copy file
        print(f"Copying: {original_path} -> {target_file_path}")
        shutil.copy2(original_path, target_file_path)
        
        # Decode file
        print(f"Decoding: {filename} in {target_dir}...")
        try:
            # Jalankan w3strings.exe dari folder tempat file target berada
            subprocess.run([W3STRINGS_EXE, '--decode', filename], cwd=target_dir, check=True)
        except subprocess.CalledProcessError as e:
            print(f"Gagal decode {filename}. Error: {e}")
        except Exception as e:
            print(f"Error tak terduga: {e}")
            
    print("Proses Selesai. Cek folder 'decoded_output'.")

if __name__ == "__main__":
    main()

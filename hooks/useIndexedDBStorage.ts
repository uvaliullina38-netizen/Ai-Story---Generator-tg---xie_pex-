

import { useState, useEffect, useCallback, useRef } from 'react';

const DB_NAME = 'AIStoryWeaverDB';
const DB_VERSION = 1; 
const STORE_NAME = 'appState';
const KEY = 'stories';

const openDB = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
        request.onupgradeneeded = (event) => {
            const db = (event.target as IDBOpenDBRequest).result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
    });
};

const getFromDB = async <T>(db: IDBDatabase): Promise<T | undefined> => {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(KEY);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
};

const setToDB = async <T>(db: IDBDatabase, value: T): Promise<void> => {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(value, KEY);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve();
    });
};

export function useIndexedDBStorage<T>(initialValue: T): [T, (value: React.SetStateAction<T>) => void, boolean] {
    const [storedValue, setStoredValue] = useState<T>(initialValue);
    const [isLoading, setIsLoading] = useState(true);
    // FIX: `useRef` was used without being imported. It has been added to the react import statement above.
    const dbRef = useRef<IDBDatabase | null>(null);

    useEffect(() => {
        const initDB = async () => {
            try {
                const db = await openDB();
                dbRef.current = db;
                const value = await getFromDB<T>(db);
                if (value !== undefined) {
                    setStoredValue(value);
                } else {
                    await setToDB(db, initialValue);
                }
            } catch (error) {
                console.error("Failed to initialize IndexedDB:", error);
            } finally {
                setIsLoading(false);
            }
        };
        initDB();

        return () => {
            dbRef.current?.close();
        }
    }, []); 

    const setValue = useCallback((value: React.SetStateAction<T>) => {
        const valueToStore = value instanceof Function ? value(storedValue) : value;
        setStoredValue(valueToStore);
        
        const saveData = async () => {
            if (!dbRef.current || dbRef.current.version !== DB_VERSION) {
                 dbRef.current?.close();
                 dbRef.current = await openDB();
            }
            try {
                await setToDB(dbRef.current, valueToStore);
            } catch (error) {
                console.error("Failed to save to IndexedDB:", error);
            }
        };
        saveData();
    }, [storedValue]);

    return [storedValue, setValue, isLoading];
}
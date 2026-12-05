use std::{
    alloc::{GlobalAlloc, Layout, System},
    hint::black_box,
    sync::atomic::{AtomicBool, AtomicIsize, AtomicUsize, Ordering},
    time::Instant,
};

struct TrackingAlloc;

static ENABLED: AtomicBool = AtomicBool::new(false);
static CURRENT: AtomicIsize = AtomicIsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);
static TOTAL: AtomicUsize = AtomicUsize::new(0);
static COUNT: AtomicUsize = AtomicUsize::new(0);

#[global_allocator]
static GLOBAL: TrackingAlloc = TrackingAlloc;

#[derive(Debug, Clone, Copy, Default)]
pub struct AllocSnapshot {
    pub peak_bytes: usize,
    pub total_bytes: usize,
    pub alloc_count: usize,
}

fn record(delta: isize, added_bytes: usize) {
    if ENABLED.load(Ordering::Relaxed) {
        if added_bytes > 0 {
            COUNT.fetch_add(1, Ordering::Relaxed);
            TOTAL.fetch_add(added_bytes, Ordering::Relaxed);
        }
        let prev = CURRENT.fetch_add(delta, Ordering::Relaxed);
        if delta > 0 {
            PEAK.fetch_max((prev + delta).max(0) as usize, Ordering::Relaxed);
        }
    }
}

unsafe impl GlobalAlloc for TrackingAlloc {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let ptr = unsafe { System.alloc(layout) };
        if !ptr.is_null() {
            record(layout.size() as isize, layout.size());
        }
        ptr
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        record(-(layout.size() as isize), 0);
        unsafe { System.dealloc(ptr, layout) };
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        let ptr = unsafe { System.alloc_zeroed(layout) };
        if !ptr.is_null() {
            record(layout.size() as isize, layout.size());
        }
        ptr
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        let new_ptr = unsafe { System.realloc(ptr, layout, new_size) };
        if !new_ptr.is_null() {
            record(new_size as isize - layout.size() as isize, new_size);
        }
        new_ptr
    }
}

pub fn measure<T>(repeats: usize, mut f: impl FnMut() -> T) -> (T, u128, AllocSnapshot) {
    ENABLED.store(false, Ordering::SeqCst);
    CURRENT.store(0, Ordering::SeqCst);
    PEAK.store(0, Ordering::SeqCst);
    TOTAL.store(0, Ordering::SeqCst);
    COUNT.store(0, Ordering::SeqCst);
    ENABLED.store(true, Ordering::SeqCst);

    let t0 = Instant::now();
    let out = f();
    let mut ns = t0.elapsed().as_nanos();

    ENABLED.store(false, Ordering::SeqCst);
    let snap = AllocSnapshot {
        peak_bytes: PEAK.load(Ordering::SeqCst),
        total_bytes: TOTAL.load(Ordering::SeqCst),
        alloc_count: COUNT.load(Ordering::SeqCst),
    };

    if ns < 500_000 && repeats > 1 {
        let mut times = vec![0u128; repeats];
        for slot in &mut times {
            let s = Instant::now();
            let v = f();
            *slot = s.elapsed().as_nanos();
            black_box(v);
        }
        times.sort_unstable();
        ns = times[repeats / 2];
    }

    (out, ns, snap)
}

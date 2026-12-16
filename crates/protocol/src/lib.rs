//! Shared types between the Skyarc desktop core and the agent runtime.
//!
//! The wire format (JSON-RPC over a per-user named pipe) arrives in phase 1.
//! For now this crate holds the types every other crate agrees on.

use std::fmt;

/// Version of the core ↔ agent protocol. Bumped on any breaking change.
pub const PROTOCOL_VERSION: u32 = 0;

/// Upper bound of the normalised coordinate grid, inclusive.
///
/// Models see every screen as a `0..=1000` grid on both axes, whatever its
/// real size or DPI. The core maps grid points to physical pixels.
pub const GRID_MAX: u16 = 1000;

/// A point on the normalised `0..=GRID_MAX` grid.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct GridPoint {
    x: u16,
    y: u16,
}

/// A coordinate fell outside the `0..=GRID_MAX` grid.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OutOfGrid {
    /// The rejected x value.
    pub x: u16,
    /// The rejected y value.
    pub y: u16,
}

impl fmt::Display for OutOfGrid {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "point ({}, {}) is outside the 0..={GRID_MAX} grid",
            self.x, self.y
        )
    }
}

impl std::error::Error for OutOfGrid {}

impl GridPoint {
    /// Creates a grid point.
    ///
    /// # Errors
    ///
    /// Returns [`OutOfGrid`] if either coordinate is above [`GRID_MAX`].
    pub const fn new(x: u16, y: u16) -> Result<Self, OutOfGrid> {
        if x > GRID_MAX || y > GRID_MAX {
            return Err(OutOfGrid { x, y });
        }
        Ok(Self { x, y })
    }

    /// Horizontal position, `0` = left edge, `GRID_MAX` = right edge.
    #[must_use]
    pub const fn x(self) -> u16 {
        self.x
    }

    /// Vertical position, `0` = top edge, `GRID_MAX` = bottom edge.
    #[must_use]
    pub const fn y(self) -> u16 {
        self.y
    }

    /// Maps the point to a pixel inside a rectangle `width` × `height`.
    ///
    /// Rounds to the nearest pixel and never returns a value outside
    /// `0..width` / `0..height`. A zero-sized rectangle maps to `(0, 0)`.
    #[must_use]
    pub fn to_pixels(self, width: u32, height: u32) -> (u32, u32) {
        (scale(self.x, width), scale(self.y, height))
    }
}

fn scale(value: u16, extent: u32) -> u32 {
    if extent == 0 {
        return 0;
    }
    let max_pixel = u64::from(extent - 1);
    let scaled = (u64::from(value) * max_pixel + u64::from(GRID_MAX) / 2) / u64::from(GRID_MAX);
    // `scaled <= max_pixel < u32::MAX`, so the conversion cannot fail.
    u32::try_from(scaled).unwrap_or(extent - 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_grid_corners() {
        assert!(GridPoint::new(0, 0).is_ok());
        assert!(GridPoint::new(GRID_MAX, GRID_MAX).is_ok());
    }

    #[test]
    fn rejects_points_off_the_grid() {
        assert_eq!(GridPoint::new(1001, 5), Err(OutOfGrid { x: 1001, y: 5 }));
        assert_eq!(GridPoint::new(5, 1001), Err(OutOfGrid { x: 5, y: 1001 }));
    }

    #[test]
    fn maps_corners_to_first_and_last_pixel() {
        let top_left = GridPoint::new(0, 0).unwrap();
        let bottom_right = GridPoint::new(GRID_MAX, GRID_MAX).unwrap();
        assert_eq!(top_left.to_pixels(1920, 1080), (0, 0));
        assert_eq!(bottom_right.to_pixels(1920, 1080), (1919, 1079));
    }

    #[test]
    fn maps_centre_to_middle_pixel() {
        let centre = GridPoint::new(500, 500).unwrap();
        assert_eq!(centre.to_pixels(1920, 1080), (960, 540));
    }

    #[test]
    fn zero_sized_rectangle_maps_to_origin() {
        let p = GridPoint::new(700, 300).unwrap();
        assert_eq!(p.to_pixels(0, 0), (0, 0));
    }

    #[test]
    fn never_leaves_the_rectangle() {
        for v in (0..=GRID_MAX).step_by(37) {
            let p = GridPoint::new(v, v).unwrap();
            let (x, y) = p.to_pixels(3, 7);
            assert!(x < 3 && y < 7, "({x}, {y}) out of 3x7 for grid {v}");
        }
    }
}
